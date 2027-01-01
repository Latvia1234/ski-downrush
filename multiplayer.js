import * as THREE from 'three';
import { getCourseCenterX, getTerrainHeight, getTerrainNormal } from './terrain.js';
import {
  DEFAULT_JACKET_COLOR_ID,
  getJacketColorEntry,
  loadRealisticSkierGLBAssembly,
} from './skier.js';

const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const TOPIC_PREFIX = 'skidownrush/v1/room/';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_ROOM_PLAYERS = 8;
const POSE_SEND_INTERVAL_MS = 55; // ~18 Hz real-time kinematic sync
const HEARTBEAT_INTERVAL_MS = 2500;
const PLAYER_STALE_MS = 9500;

const JACKET_STORAGE_KEY = 'ski-downrush:jacket-color';
const MP_NAME_STORAGE_KEY = 'ski-downrush:player-name';

// ============================================================================
// 0. Zero-Dependency Native MQTT 3.1.1 over TLS WebSocket (20ms RTT, Works on All NATs/iPads)
// ============================================================================

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function encodeRemainingLength(len) {
  const out = [];
  let rem = len;
  do {
    let byte = rem % 128;
    rem = Math.floor(rem / 128);
    if (rem > 0) byte |= 128;
    out.push(byte);
  } while (rem > 0);
  return out;
}

function encodeMqttString(str) {
  const bytes = textEncoder.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function buildMqttConnect(clientId, keepAliveSec = 30) {
  const proto = encodeMqttString('MQTT');
  const cid = encodeMqttString(clientId);
  const vhLen = proto.length + 4;
  const rem = encodeRemainingLength(vhLen + cid.length);
  const pkt = new Uint8Array(1 + rem.length + vhLen + cid.length);
  let off = 0;
  pkt[off++] = 0x10; // CONNECT
  pkt.set(rem, off);
  off += rem.length;
  pkt.set(proto, off);
  off += proto.length;
  pkt[off++] = 4; // MQTT 3.1.1
  pkt[off++] = 0x02; // Clean session
  pkt[off++] = (keepAliveSec >> 8) & 0xff;
  pkt[off++] = keepAliveSec & 0xff;
  pkt.set(cid, off);
  return pkt;
}

function buildMqttSubscribe(packetId, topic) {
  const tBytes = encodeMqttString(topic);
  const bodyLen = 2 + tBytes.length + 1;
  const rem = encodeRemainingLength(bodyLen);
  const pkt = new Uint8Array(1 + rem.length + bodyLen);
  let off = 0;
  pkt[off++] = 0x82; // SUBSCRIBE (QoS 1 required by spec)
  pkt.set(rem, off);
  off += rem.length;
  pkt[off++] = (packetId >> 8) & 0xff;
  pkt[off++] = packetId & 0xff;
  pkt.set(tBytes, off);
  off += tBytes.length;
  pkt[off++] = 0; // Requested QoS 0
  return pkt;
}

function buildMqttPublish(topic, jsonStr) {
  const tBytes = encodeMqttString(topic);
  const pBytes = textEncoder.encode(jsonStr);
  const bodyLen = tBytes.length + pBytes.length;
  const rem = encodeRemainingLength(bodyLen);
  const pkt = new Uint8Array(1 + rem.length + bodyLen);
  let off = 0;
  pkt[off++] = 0x30; // PUBLISH QoS 0
  pkt.set(rem, off);
  off += rem.length;
  pkt.set(tBytes, off);
  off += tBytes.length;
  pkt.set(pBytes, off);
  return pkt;
}

const MQTT_PINGREQ = new Uint8Array([0xc0, 0x00]);
const MQTT_DISCONNECT = new Uint8Array([0xe0, 0x00]);

/**
 * Connects a clean MQTT-over-WSS room channel subscribed to `topic`.
 * Automatically fails over across redundant TLS brokers if the primary is unreachable.
 */
async function connectMqttRoomChannel(topic, { onMessage, onClose, brokers = MQTT_BROKERS }) {
  let lastErr = null;

  for (const brokerUrl of brokers) {
    try {
      const channel = await new Promise((resolve, reject) => {
        const ws = new WebSocket(brokerUrl, 'mqtt');
        ws.binaryType = 'arraybuffer';

        let settled = false;
        let connected = false;
        let closedByClient = false;
        let pingTimer = 0;
        const clientId = `sdr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

        const timer = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          closedByClient = true;
          try {
            ws.close();
          } catch {
            // Ignore
          }
          reject(new Error(`Timed out connecting to ${brokerUrl}`));
        }, 12000);

        ws.onopen = () => {
          ws.send(buildMqttConnect(clientId, 30));
        };

        ws.onmessage = (event) => {
          if (!(event.data instanceof ArrayBuffer)) return;
          const bytes = new Uint8Array(event.data);
          let idx = 0;

          while (idx < bytes.length) {
            const header = bytes[idx++];
            const pktType = header >> 4;
            let mul = 1;
            let remLen = 0;
            let digit = 0;
            do {
              if (idx >= bytes.length) return;
              digit = bytes[idx++];
              remLen += (digit & 0x7f) * mul;
              mul *= 128;
            } while ((digit & 0x80) !== 0);

            const bodyStart = idx;
            const bodyEnd = bodyStart + remLen;
            idx = bodyEnd;
            if (bodyEnd > bytes.length) break;

            if (pktType === 2) {
              // CONNACK
              const returnCode = bytes[bodyStart + 1];
              if (returnCode !== 0) {
                if (!settled) {
                  settled = true;
                  closedByClient = true;
                  window.clearTimeout(timer);
                  ws.close();
                  reject(new Error('Multiplayer relay rejected connection.'));
                }
                return;
              }
              ws.send(buildMqttSubscribe(1, topic));
            } else if (pktType === 9) {
              // SUBACK — room channel is live and ready!
              if (!settled) {
                settled = true;
                connected = true;
                window.clearTimeout(timer);
                pingTimer = window.setInterval(() => {
                  if (ws.readyState === WebSocket.OPEN) {
                    try {
                      ws.send(MQTT_PINGREQ);
                    } catch {
                      // Ignore
                    }
                  }
                }, 18000);
                resolve({
                  brokerUrl,
                  publish(obj) {
                    if (ws.readyState !== WebSocket.OPEN) return;
                    try {
                      ws.send(buildMqttPublish(topic, JSON.stringify(obj)));
                    } catch {
                      // Ignore transient send error
                    }
                  },
                  close() {
                    closedByClient = true;
                    window.clearInterval(pingTimer);
                    if (ws.readyState === WebSocket.OPEN) {
                      try {
                        ws.send(MQTT_DISCONNECT);
                      } catch {
                        // Ignore
                      }
                    }
                    try {
                      ws.close();
                    } catch {
                      // Ignore
                    }
                  },
                });
              }
            } else if (pktType === 3) {
              // PUBLISH
              const topicLen = (bytes[bodyStart] << 8) | bytes[bodyStart + 1];
              const qos = (header >> 1) & 0x03;
              const payloadStart = bodyStart + 2 + topicLen + (qos > 0 ? 2 : 0);
              if (payloadStart <= bodyEnd) {
                try {
                  const text = textDecoder.decode(bytes.subarray(payloadStart, bodyEnd));
                  const parsed = JSON.parse(text);
                  onMessage?.(parsed);
                } catch {
                  // Ignore malformed JSON payloads
                }
              }
            }
          }
        };

        ws.onerror = () => {
          if (!settled) {
            settled = true;
            closedByClient = true;
            window.clearTimeout(timer);
            reject(new Error(`Could not reach ${brokerUrl}`));
          }
        };

        ws.onclose = () => {
          window.clearInterval(pingTimer);
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            reject(new Error('Multiplayer relay closed during connect.'));
          } else if (connected && !closedByClient) {
            onClose?.();
          }
        };
      });

      return channel;
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('Could not connect to multiplayer relay. Check your connection.');
}

function generateRoomCode(length = 5) {
  let code = '';
  const bytes = new Uint8Array(length);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i += 1) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < length; i += 1) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
  }
  return code;
}

function generatePlayerId() {
  const rand = Math.random().toString(36).slice(2, 9);
  return `skier-${Date.now().toString(36)}-${rand}`;
}

export function sanitizeRoomCode(raw) {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function sanitizePlayerName(raw) {
  const cleaned = String(raw ?? '')
    .replace(/[^\p{L}\p{N} _.-]/gu, '')
    .trim()
    .slice(0, 20);
  return cleaned || 'Alpine Racer';
}

export function loadSavedJacketColor() {
  try {
    const saved = window.localStorage.getItem(JACKET_STORAGE_KEY);
    if (saved) return getJacketColorEntry(saved).id;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_JACKET_COLOR_ID;
}

export function saveJacketColor(colorId) {
  try {
    window.localStorage.setItem(JACKET_STORAGE_KEY, getJacketColorEntry(colorId).id);
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedMultiplayerName() {
  try {
    return window.localStorage.getItem(MP_NAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveMultiplayerName(name) {
  try {
    window.localStorage.setItem(MP_NAME_STORAGE_KEY, sanitizePlayerName(name));
  } catch {
    // Ignore storage errors
  }
}

export function computeSlotLateralOffset(slotIndex, totalPlayers) {
  const count = Math.max(1, totalPlayers);
  return (slotIndex - (count - 1) * 0.5) * 2.25;
}

// ============================================================================
// 1. Floating 3D Rival Nameplate Sprite & Photorealistic Remote GLB Skier Rig
// ============================================================================

function drawNameplateCanvas(canvas, name, jacketHex, gapLabel = '') {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const maxName = name.length > 14 ? `${name.slice(0, 13)}…` : name;
  ctx.save();
  ctx.font = '800 30px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  const nameW = ctx.measureText(maxName).width;
  let gapW = 0;
  if (gapLabel) {
    ctx.font = '700 22px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    gapW = ctx.measureText(gapLabel).width;
  }

  const dotR = 13;
  const innerPadX = 24;
  const contentW = dotR * 2 + 14 + Math.max(nameW, gapW);
  const pillW = Math.min(w - 16, Math.max(150, contentW + innerPadX * 2));
  const pillH = gapLabel ? 86 : 64;
  const pillX = (w - pillW) * 0.5;
  const pillY = (h - pillH) * 0.5;
  const rx = pillH * 0.5;

  ctx.beginPath();
  ctx.moveTo(pillX + rx, pillY);
  ctx.lineTo(pillX + pillW - rx, pillY);
  ctx.quadraticCurveTo(pillX + pillW, pillY, pillX + pillW, pillY + rx);
  ctx.lineTo(pillX + pillW, pillY + pillH - rx);
  ctx.quadraticCurveTo(pillX + pillW, pillY + pillH, pillX + pillW - rx, pillY + pillH);
  ctx.lineTo(pillX + rx, pillY + pillH);
  ctx.quadraticCurveTo(pillX, pillY + pillH, pillX, pillY + pillH - rx);
  ctx.lineTo(pillX, pillY + rx);
  ctx.quadraticCurveTo(pillX, pillY, pillX + rx, pillY);
  ctx.closePath();

  ctx.fillStyle = 'rgba(8, 18, 32, 0.84)';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(216, 236, 255, 0.58)';
  ctx.stroke();

  const dotX = pillX + innerPadX + dotR;
  const dotY = h * 0.5;
  ctx.beginPath();
  ctx.arc(dotX, dotY, dotR, 0, Math.PI * 2);
  ctx.fillStyle = jacketHex;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = '800 30px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#f5faff';
  const textX = dotX + dotR + 14;
  ctx.fillText(maxName, textX, gapLabel ? pillY + pillH * 0.35 : dotY + 1);

  if (gapLabel) {
    ctx.font = '700 22px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = gapLabel.startsWith('+') ? '#4ee6a3' : '#ffd285';
    ctx.fillText(gapLabel, textX, pillY + pillH * 0.72);
  }
  ctx.restore();
}

function createRemoteSkierRig(sunDirection, playerInfo) {
  const root = new THREE.Group();
  root.name = `RemoteRacer_${playerInfo.id}`;

  const slopePivot = new THREE.Group();
  root.add(slopePivot);

  const leanPivot = new THREE.Group();
  slopePivot.add(leanPivot);

  const skiLeft = new THREE.Group();
  skiLeft.position.set(-0.145, 0, 0);
  const skiRight = new THREE.Group();
  skiRight.position.set(0.145, 0, 0);
  leanPivot.add(skiLeft, skiRight);

  const colorEntry = getJacketColorEntry(playerInfo.jacketColor);

  // Instant clean placeholder matching jacket color while Rocketbox GLB mounts
  const placeholderGroup = new THREE.Group();
  const placeholderJacketMat = new THREE.MeshStandardMaterial({
    color: colorEntry.hex,
    roughness: 0.55,
    metalness: 0.05,
  });
  const placeholderDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    roughness: 0.7,
  });
  const placeholderHelmetMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7fc,
    roughness: 0.25,
  });
  const pTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.44, 6, 10), placeholderJacketMat);
  pTorso.position.set(0, 1.15, 0);
  pTorso.castShadow = true;
  const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 10), placeholderHelmetMat);
  pHead.position.set(0, 1.56, -0.02);
  pHead.castShadow = true;
  const pLegGeo = new THREE.CapsuleGeometry(0.08, 0.62, 6, 8);
  for (const sx of [-0.14, 0.14]) {
    const leg = new THREE.Mesh(pLegGeo, placeholderDarkMat);
    leg.position.set(sx, 0.46, 0.02);
    leg.castShadow = true;
    placeholderGroup.add(leg);
  }
  const pSkiGeo = new THREE.BoxGeometry(0.11, 0.026, 1.75);
  for (const sx of [-0.145, 0.145]) {
    const ski = new THREE.Mesh(pSkiGeo, placeholderDarkMat);
    ski.position.set(sx, 0.02, -0.04);
    placeholderGroup.add(ski);
  }
  placeholderGroup.add(pTorso, pHead);
  leanPivot.add(placeholderGroup);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sctx = shadowCanvas.getContext('2d');
  if (sctx) {
    const g = sctx.createRadialGradient(32, 32, 3, 32, 32, 30);
    g.addColorStop(0, 'rgba(18, 36, 66, 0.56)');
    g.addColorStop(0.6, 'rgba(24, 48, 86, 0.22)');
    g.addColorStop(1, 'rgba(24, 48, 86, 0)');
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, 64, 64);
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const shadowGeo = new THREE.PlaneGeometry(1.35, 2.05);
  shadowGeo.rotateX(-Math.PI * 0.5);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.035;
  root.add(contactShadow);

  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 512;
  labelCanvas.height = 112;
  drawNameplateCanvas(labelCanvas, playerInfo.name, colorEntry.hex, '');
  const labelTex = new THREE.CanvasTexture(labelCanvas);
  labelTex.colorSpace = THREE.SRGBColorSpace;
  const labelMat = new THREE.SpriteMaterial({
    map: labelTex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const nameplate = new THREE.Sprite(labelMat);
  nameplate.position.set(0, 2.38, 0);
  nameplate.scale.set(2.25, 0.49, 1);
  root.add(nameplate);

  let glbRig = null;
  let disposed = false;
  let currentName = playerInfo.name;
  let currentHex = colorEntry.hex;
  let lastGapLabel = '';

  loadRealisticSkierGLBAssembly(sunDirection, currentHex)
    .then((built) => {
      if (disposed) {
        built.dispose();
        return;
      }
      glbRig = built;
      glbRig.setJacketColor(currentHex);
      placeholderGroup.visible = false;
      leanPivot.add(built.bodyHolder);
      skiLeft.add(built.leftSkiGroup);
      skiRight.add(built.rightSkiGroup);
      glbRig.updatePose({
        bendL: 0.34,
        bendR: 0.34,
        tuckAmount: 0.12,
        carveAngle: 0,
        steerInput: 0,
        brakeInput: 0,
        landingCompression: 0,
        bumpCompression: 0,
        airExtend: 0,
        grounded: true,
      });
    })
    .catch((err) => {
      console.warn('Remote GLB skier load failed; keeping placeholder:', err);
    });

  const startX = getCourseCenterX(0) + computeSlotLateralOffset(playerInfo.slotIndex ?? 0, 2);
  const startY = getTerrainHeight(startX, 0);
  const curPos = new THREE.Vector3(startX, startY, 0);
  const targetPos = curPos.clone();
  const targetVel = new THREE.Vector3();
  const tmpNormal = new THREE.Vector3(0, 1, 0);

  let curHeading = 0;
  let targetHeading = 0;
  let curLean = 0;
  let targetLean = 0;
  let curPitch = 0;
  let targetPitch = 0;
  let curTuck = 0.12;
  let targetTuck = 0.12;
  let curGrounded = true;
  let lastPacketMs = performance.now();

  root.position.copy(curPos);

  function setIdentity(name, jacketColorId) {
    const entry = getJacketColorEntry(jacketColorId);
    const changed = name !== currentName || entry.hex !== currentHex;
    currentName = name;
    currentHex = entry.hex;
    placeholderJacketMat.color.set(currentHex);
    if (glbRig) glbRig.setJacketColor(currentHex);
    if (changed) {
      drawNameplateCanvas(labelCanvas, currentName, currentHex, lastGapLabel);
      labelTex.needsUpdate = true;
    }
  }

  function snapToSlot(slotIndex, totalPlayers) {
    const x = getCourseCenterX(0) + computeSlotLateralOffset(slotIndex, totalPlayers);
    const y = getTerrainHeight(x, 0);
    const xAhead = getCourseCenterX(-18);
    const h = Math.atan2(-(xAhead - getCourseCenterX(0)), 18);

    curPos.set(x, y, 0);
    targetPos.copy(curPos);
    targetVel.set(0, 0, 0);
    curHeading = targetHeading = h;
    curLean = targetLean = 0;
    curTuck = targetTuck = 0.12;
    curGrounded = true;
    getTerrainNormal(x, 0, tmpNormal);
    curPitch = targetPitch = Math.asin(
      THREE.MathUtils.clamp(-(tmpNormal.x * -Math.sin(h) + tmpNormal.z * -Math.cos(h)), -0.6, 0.6),
    );
    root.position.copy(curPos);
    root.rotation.set(0, curHeading, 0);
    slopePivot.rotation.x = curPitch;
    leanPivot.rotation.z = 0;
  }

  function applyNetworkPose(p) {
    if (typeof p.x === 'number' && typeof p.z === 'number') {
      targetPos.set(p.x, p.y ?? getTerrainHeight(p.x, p.z), p.z);
    }
    targetVel.set(p.vx ?? 0, p.vy ?? 0, p.vz ?? 0);
    targetHeading = p.h ?? targetHeading;
    targetLean = p.l ?? 0;
    targetPitch = p.p ?? 0;
    targetTuck = p.tuck ?? 0.12;
    curGrounded = p.g !== false;
    lastPacketMs = performance.now();
  }

  function update(dt, localSkierPos, isRacing, camera) {
    const ageSec = Math.min(0.16, Math.max(0, (performance.now() - lastPacketMs) * 0.001));
    const predX = targetPos.x + targetVel.x * ageSec;
    const predY = targetPos.y + targetVel.y * ageSec;
    const predZ = targetPos.z + targetVel.z * ageSec;

    const distSq =
      (predX - curPos.x) * (predX - curPos.x) +
      (predY - curPos.y) * (predY - curPos.y) +
      (predZ - curPos.z) * (predZ - curPos.z);

    if (distSq > 36) {
      curPos.set(predX, predY, predZ);
    } else {
      const alpha = 1 - Math.exp(-dt * 15);
      curPos.x = THREE.MathUtils.lerp(curPos.x, predX, alpha);
      curPos.y = THREE.MathUtils.lerp(curPos.y, predY, alpha);
      curPos.z = THREE.MathUtils.lerp(curPos.z, predZ, alpha);
    }

    const angAlpha = 1 - Math.exp(-dt * 14);
    curHeading = THREE.MathUtils.lerp(curHeading, targetHeading, angAlpha);
    curLean = THREE.MathUtils.lerp(curLean, targetLean, angAlpha);
    curPitch = THREE.MathUtils.lerp(curPitch, targetPitch, angAlpha);
    curTuck = THREE.MathUtils.lerp(curTuck, targetTuck, angAlpha);

    root.position.copy(curPos);
    root.rotation.set(0, curHeading, 0);
    slopePivot.rotation.x = curPitch;
    leanPivot.rotation.z = curLean;

    const estCarve = THREE.MathUtils.clamp(-curLean * 1.45, -1, 1);
    const skiRoll = -estCarve * 0.44 * (curGrounded ? 1 : 0.2);
    skiLeft.rotation.set(0, 0, skiRoll);
    skiRight.rotation.set(0, 0, skiRoll);

    if (glbRig) {
      const baseCrouch = THREE.MathUtils.clamp(0.34 + curTuck * 0.46 + Math.abs(estCarve) * 0.20, 0.12, 0.95);
      glbRig.updatePose({
        bendL: baseCrouch - estCarve * 0.15,
        bendR: baseCrouch + estCarve * 0.15,
        tuckAmount: curTuck,
        carveAngle: estCarve,
        steerInput: estCarve,
        brakeInput: 0,
        landingCompression: 0,
        bumpCompression: 0,
        airExtend: curGrounded ? 0 : 0.65,
        grounded: curGrounded,
      });
    }

    if (camera) {
      const camDist = camera.position.distanceTo(curPos);
      const scaleMul = THREE.MathUtils.clamp(0.58 + camDist * 0.02, 0.65, 4.4);
      nameplate.scale.set(1.85 * scaleMul, 0.405 * scaleMul, 1);
      nameplate.position.y = 2.08 + Math.min(2.4, camDist * 0.016);
    }

    if (isRacing && localSkierPos) {
      const deltaM = Math.round(localSkierPos.z - curPos.z);
      const gapText =
        Math.abs(deltaM) < 2 ? 'Neck & Neck' : deltaM > 0 ? `+${deltaM}m ahead` : `${Math.abs(deltaM)}m behind`;
      if (gapText !== lastGapLabel) {
        lastGapLabel = gapText;
        drawNameplateCanvas(labelCanvas, currentName, currentHex, lastGapLabel);
        labelTex.needsUpdate = true;
      }
    } else if (lastGapLabel !== '') {
      lastGapLabel = '';
      drawNameplateCanvas(labelCanvas, currentName, currentHex, '');
      labelTex.needsUpdate = true;
    }
  }

  function dispose() {
    disposed = true;
    glbRig?.dispose();
    placeholderGroup.traverse((n) => {
      if (n.isMesh) n.geometry?.dispose();
    });
    placeholderJacketMat.dispose();
    placeholderDarkMat.dispose();
    placeholderHelmetMat.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
    shadowTex.dispose();
    labelMat.dispose();
    labelTex.dispose();
  }

  return {
    root,
    setIdentity,
    snapToSlot,
    applyNetworkPose,
    update,
    dispose,
  };
}

// ============================================================================
// 2. Real-Time Multiplayer Room Controller (Host-Authoritative over MQTT-WSS)
// ============================================================================

export function createMultiplayerController({ scene, camera, sunDirection, callbacks = {} }) {
  const remoteGroup = new THREE.Group();
  remoteGroup.name = 'MultiplayerRemoteRacers';
  scene.add(remoteGroup);

  const localPlayerId = generatePlayerId();
  let localName = sanitizePlayerName(loadSavedMultiplayerName());
  let localJacketColor = loadSavedJacketColor();

  let channel = null;
  const remoteRigs = new Map();

  let isHost = false;
  let roomCode = '';
  let status = 'idle'; // 'idle' | 'connecting' | 'lobby' | 'countdown' | 'racing' | 'finished'
  let players = new Map();
  let winnerId = null;
  let countdownEndMs = 0;
  let lastCountdownDisplayed = null;
  let lastPoseSentMs = 0;
  let lastHeartbeatMs = 0;
  let localFinishSent = false;

  function emitStateChange(extra = {}) {
    callbacks.onStateChange?.({
      status,
      isHost,
      roomCode,
      localPlayerId,
      localName,
      localJacketColor,
      winnerId,
      players: getSortedPlayersList(),
      standings: getRaceStandings(),
      ...extra,
    });
  }

  function getSortedPlayersList() {
    return Array.from(players.values()).sort((a, b) => (a.slotIndex ?? 0) - (b.slotIndex ?? 0));
  }

  function getRaceStandings() {
    return Array.from(players.values()).sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTime ?? 9999) - (b.finishTime ?? 9999);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return (a.z ?? 0) - (b.z ?? 0);
    });
  }

  function assignSlotIndices() {
    const ordered = Array.from(players.values()).sort((a, b) => {
      if (a.isHost && !b.isHost) return -1;
      if (!a.isHost && b.isHost) return 1;
      return (a.joinedAt ?? 0) - (b.joinedAt ?? 0);
    });
    ordered.forEach((p, idx) => {
      p.slotIndex = idx;
    });
  }

  function serializeRoomState() {
    return {
      type: 'room_state',
      senderId: localPlayerId,
      code: roomCode,
      status,
      winnerId,
      players: getSortedPlayersList().map((p) => ({
        id: p.id,
        name: p.name,
        jacketColor: p.jacketColor,
        isHost: Boolean(p.isHost),
        slotIndex: p.slotIndex ?? 0,
        finished: Boolean(p.finished),
        finishTime: p.finishTime ?? null,
        z: p.z ?? 0,
        progress: p.progress ?? 0,
      })),
    };
  }

  function publishMsg(payload) {
    channel?.publish({ ...payload, senderId: localPlayerId });
  }

  function syncRemoteRigs() {
    const totalPlayers = players.size;

    for (const [pid, rig] of remoteRigs.entries()) {
      if (!players.has(pid) || pid === localPlayerId) {
        remoteGroup.remove(rig.root);
        rig.dispose();
        remoteRigs.delete(pid);
      }
    }

    for (const p of players.values()) {
      if (p.id === localPlayerId) continue;
      let rig = remoteRigs.get(p.id);
      if (!rig) {
        rig = createRemoteSkierRig(sunDirection, p);
        rig.snapToSlot(p.slotIndex ?? 0, totalPlayers);
        remoteGroup.add(rig.root);
        remoteRigs.set(p.id, rig);
      } else {
        rig.setIdentity(p.name, p.jacketColor);
        if (status === 'lobby' || status === 'countdown') {
          rig.snapToSlot(p.slotIndex ?? 0, totalPlayers);
        }
      }
    }
  }

  function beginLocalCountdown(durationMs = 3100) {
    status = 'countdown';
    winnerId = null;
    localFinishSent = false;
    countdownEndMs = performance.now() + durationMs;
    lastCountdownDisplayed = null;

    const total = players.size;
    for (const p of players.values()) {
      p.finished = false;
      p.finishTime = null;
      p.z = 0;
      p.progress = 0;
      const rig = remoteRigs.get(p.id);
      if (rig) rig.snapToSlot(p.slotIndex ?? 0, total);
    }

    const me = players.get(localPlayerId);
    const myOffset = computeSlotLateralOffset(me?.slotIndex ?? 0, total);
    callbacks.onCountdownStart?.({
      lateralOffset: myOffset,
      slotIndex: me?.slotIndex ?? 0,
      totalPlayers: total,
    });
    emitStateChange({ countdownNumber: 3 });
  }

  function checkRaceCompletionOnHost() {
    if (!isHost) return;
    const allFinished = Array.from(players.values()).every((p) => p.finished);
    if (allFinished && status === 'racing') {
      status = 'finished';
      callbacks.onRaceFinished?.(getRaceStandings(), winnerId);
    }
  }

  function handleIncomingMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.senderId === localPlayerId) return; // Ignore our own MQTT echo

    // Direct 1-hop real-time pose updates from any racer in the room
    if (msg.type === 'pose') {
      const p = players.get(msg.id);
      if (p) {
        p.z = msg.z ?? p.z;
        p.progress = msg.prog ?? p.progress;
        p.lastSeenMs = performance.now();
      }
      const rig = remoteRigs.get(msg.id);
      if (rig) rig.applyNetworkPose(msg);
      return;
    }

    if (isHost) {
      switch (msg.type) {
        case 'hello': {
          const pid = String(msg.playerId || '');
          if (!pid || pid === localPlayerId) return;
          if (players.size >= MAX_ROOM_PLAYERS && !players.has(pid)) {
            publishMsg({ type: 'room_error', targetId: pid, message: 'Room is full (max 8 racers).' });
            return;
          }
          if ((status === 'racing' || status === 'countdown') && !players.has(pid)) {
            publishMsg({
              type: 'room_error',
              targetId: pid,
              message: 'Race already in progress! Wait for the next round.',
            });
            return;
          }
          if (!players.has(pid)) {
            players.set(pid, {
              id: pid,
              name: sanitizePlayerName(msg.name),
              jacketColor: getJacketColorEntry(msg.jacketColor).id,
              isHost: false,
              joinedAt: Date.now(),
              lastSeenMs: performance.now(),
              slotIndex: players.size,
              finished: false,
              finishTime: null,
              z: 0,
              progress: 0,
            });
            assignSlotIndices();
          } else {
            const existing = players.get(pid);
            existing.name = sanitizePlayerName(msg.name);
            existing.jacketColor = getJacketColorEntry(msg.jacketColor).id;
            existing.lastSeenMs = performance.now();
          }
          syncRemoteRigs();
          publishMsg(serializeRoomState());
          emitStateChange();
          break;
        }
        case 'heartbeat': {
          const p = players.get(msg.playerId);
          if (p) p.lastSeenMs = performance.now();
          break;
        }
        case 'leave': {
          const pid = String(msg.playerId || '');
          if (pid && players.has(pid)) {
            players.delete(pid);
            assignSlotIndices();
            syncRemoteRigs();
            checkRaceCompletionOnHost();
            publishMsg(serializeRoomState());
            emitStateChange();
          }
          break;
        }
        case 'color_update': {
          const p = players.get(msg.playerId);
          if (!p) return;
          p.jacketColor = getJacketColorEntry(msg.jacketColor).id;
          p.lastSeenMs = performance.now();
          syncRemoteRigs();
          publishMsg(serializeRoomState());
          emitStateChange();
          break;
        }
        case 'name_update': {
          const p = players.get(msg.playerId);
          if (!p) return;
          p.name = sanitizePlayerName(msg.name);
          p.lastSeenMs = performance.now();
          syncRemoteRigs();
          publishMsg(serializeRoomState());
          emitStateChange();
          break;
        }
        case 'finish': {
          const p = players.get(msg.id);
          if (!p || p.finished) return;
          p.finished = true;
          p.finishTime = Number(msg.finishTime) || 0;
          p.progress = 100;
          p.z = -3000;
          p.lastSeenMs = performance.now();
          if (!winnerId || p.finishTime < (players.get(winnerId)?.finishTime ?? Infinity)) {
            winnerId = p.id;
          }
          checkRaceCompletionOnHost();
          publishMsg(serializeRoomState());
          emitStateChange();
          break;
        }
        default:
          break;
      }
      return;
    }

    // Guest message handling
    switch (msg.type) {
      case 'room_error': {
        if (msg.targetId && msg.targetId !== localPlayerId) return;
        callbacks.onError?.(msg.message || 'Could not join room.');
        leaveRoom(false);
        break;
      }
      case 'host_closed': {
        callbacks.onError?.('The host closed the room.');
        leaveRoom(true);
        break;
      }
      case 'room_state': {
        roomCode = msg.code || roomCode;
        winnerId = msg.winnerId ?? null;
        const prevStatus = status;
        const nextStatus = msg.status || status;

        const nextPlayers = new Map();
        if (Array.isArray(msg.players)) {
          for (const rp of msg.players) {
            const existing = players.get(rp.id);
            nextPlayers.set(rp.id, {
              ...existing,
              ...rp,
              jacketColor: getJacketColorEntry(rp.jacketColor).id,
              lastSeenMs: performance.now(),
            });
          }
        }
        players = nextPlayers;
        if (nextStatus === 'lobby' && (prevStatus === 'connecting' || prevStatus === 'finished' || prevStatus === 'racing')) {
          status = 'lobby';
          callbacks.onLobbyEntered?.();
        } else if (nextStatus === 'finished') {
          status = 'finished';
          callbacks.onRaceFinished?.(getRaceStandings(), winnerId);
        } else if (status === 'connecting') {
          status = 'lobby';
          callbacks.onLobbyEntered?.();
        }
        syncRemoteRigs();
        emitStateChange();
        break;
      }
      case 'start_countdown': {
        beginLocalCountdown(msg.durationMs ?? 3100);
        break;
      }
      case 'return_lobby': {
        status = 'lobby';
        winnerId = null;
        localFinishSent = false;
        for (const p of players.values()) {
          p.finished = false;
          p.finishTime = null;
          p.z = 0;
          p.progress = 0;
        }
        syncRemoteRigs();
        callbacks.onLobbyEntered?.();
        emitStateChange();
        break;
      }
      default:
        break;
    }
  }

  function cleanupChannel() {
    if (channel) {
      try {
        if (status !== 'idle') {
          publishMsg(isHost ? { type: 'host_closed' } : { type: 'leave', playerId: localPlayerId });
        }
        channel.close();
      } catch {
        // Ignore
      }
      channel = null;
    }
    for (const rig of remoteRigs.values()) {
      remoteGroup.remove(rig.root);
      rig.dispose();
    }
    remoteRigs.clear();
  }

  async function createRoom(playerName, jacketColorId) {
    leaveRoom(false);
    localName = sanitizePlayerName(playerName || localName);
    localJacketColor = getJacketColorEntry(jacketColorId || localJacketColor).id;
    saveMultiplayerName(localName);
    saveJacketColor(localJacketColor);

    const code = generateRoomCode(5);
    status = 'connecting';
    isHost = true;
    roomCode = code;
    emitStateChange({ statusMessage: 'Creating alpine race room...' });

    try {
      channel = await connectMqttRoomChannel(`${TOPIC_PREFIX}${code}`, {
        onMessage: handleIncomingMessage,
        onClose: () => {
          if (status !== 'idle') {
            callbacks.onError?.('Connection to multiplayer relay lost.');
            leaveRoom(true);
          }
        },
      });

      status = 'lobby';
      winnerId = null;
      players.clear();
      players.set(localPlayerId, {
        id: localPlayerId,
        name: localName,
        jacketColor: localJacketColor,
        isHost: true,
        joinedAt: Date.now(),
        lastSeenMs: performance.now(),
        slotIndex: 0,
        finished: false,
        finishTime: null,
        z: 0,
        progress: 0,
      });

      publishMsg(serializeRoomState());
      callbacks.onLobbyEntered?.();
      emitStateChange({ statusMessage: `Room ${roomCode} ready! Share code with friends.` });
      return roomCode;
    } catch (err) {
      status = 'idle';
      isHost = false;
      roomCode = '';
      emitStateChange();
      throw err;
    }
  }

  async function joinRoom(rawCode, playerName, jacketColorId) {
    const cleanCode = sanitizeRoomCode(rawCode);
    if (cleanCode.length < 4) {
      throw new Error('Enter a valid 5-character room code.');
    }

    leaveRoom(false);
    localName = sanitizePlayerName(playerName || localName);
    localJacketColor = getJacketColorEntry(jacketColorId || localJacketColor).id;
    saveMultiplayerName(localName);
    saveJacketColor(localJacketColor);

    status = 'connecting';
    isHost = false;
    roomCode = cleanCode;
    emitStateChange({ statusMessage: `Joining room ${cleanCode}...` });

    const tryJoinOnBroker = (brokerUrl, waitMs) =>
      new Promise((resolve, reject) => {
        let settled = false;
        let retryTimer = 0;
        let timeoutTimer = 0;
        let localChannel = null;

        const finishFail = (err) => {
          if (settled) return;
          settled = true;
          window.clearInterval(retryTimer);
          window.clearTimeout(timeoutTimer);
          if (localChannel) {
            localChannel.close();
            if (channel === localChannel) channel = null;
          }
          reject(err);
        };

        connectMqttRoomChannel(`${TOPIC_PREFIX}${cleanCode}`, {
          brokers: [brokerUrl],
          onMessage: (msg) => {
            if (!settled && msg?.type === 'room_state' && msg.senderId !== localPlayerId) {
              settled = true;
              window.clearInterval(retryTimer);
              window.clearTimeout(timeoutTimer);
              handleIncomingMessage(msg);
              resolve(cleanCode);
              return;
            }
            if (!settled && msg?.type === 'room_error' && (!msg.targetId || msg.targetId === localPlayerId)) {
              const roomErr = new Error(msg.message || 'Could not join room.');
              roomErr.fatal = true;
              finishFail(roomErr);
              return;
            }
            handleIncomingMessage(msg);
          },
          onClose: () => {
            if (!settled) {
              finishFail(new Error('Connection closed before joining room.'));
            } else if (status !== 'idle') {
              callbacks.onError?.('Connection to multiplayer room lost.');
              leaveRoom(true);
            }
          },
        })
          .then((ch) => {
            if (settled) {
              ch.close();
              return;
            }
            localChannel = ch;
            channel = ch;
            const sendHello = () => {
              publishMsg({
                type: 'hello',
                playerId: localPlayerId,
                name: localName,
                jacketColor: localJacketColor,
              });
            };
            sendHello();
            retryTimer = window.setInterval(sendHello, 700);
            timeoutTimer = window.setTimeout(() => {
              finishFail(new Error(`Room "${cleanCode}" was not found. Check the 5-letter code with the host.`));
            }, waitMs);
          })
          .catch((err) => {
            finishFail(err || new Error('Could not reach multiplayer server.'));
          });
      });

    let lastErr = null;
    for (let i = 0; i < MQTT_BROKERS.length; i++) {
      try {
        const waitMs = i === 0 ? 4500 : 4000;
        return await tryJoinOnBroker(MQTT_BROKERS[i], waitMs);
      } catch (err) {
        lastErr = err;
        if (err?.fatal) break;
      }
    }

    leaveRoom(false);
    throw lastErr || new Error(`Room "${cleanCode}" was not found. Check the 5-letter code with the host.`);
  }

  function setLocalJacketColor(colorId) {
    const entry = getJacketColorEntry(colorId);
    localJacketColor = entry.id;
    saveJacketColor(localJacketColor);

    const me = players.get(localPlayerId);
    if (me) me.jacketColor = localJacketColor;

    if (status !== 'idle') {
      if (isHost) {
        publishMsg(serializeRoomState());
      } else {
        publishMsg({ type: 'color_update', playerId: localPlayerId, jacketColor: localJacketColor });
      }
    }
    emitStateChange();
    return entry;
  }

  function setLocalName(name) {
    localName = sanitizePlayerName(name);
    saveMultiplayerName(localName);
    const me = players.get(localPlayerId);
    if (me) me.name = localName;

    if (status !== 'idle') {
      if (isHost) {
        publishMsg(serializeRoomState());
      } else {
        publishMsg({ type: 'name_update', playerId: localPlayerId, name: localName });
      }
    }
    emitStateChange();
  }

  function startRace() {
    if (!isHost || (status !== 'lobby' && status !== 'finished')) return false;
    const durationMs = 3100;
    publishMsg({ type: 'start_countdown', durationMs });
    beginLocalCountdown(durationMs);
    return true;
  }

  function returnToLobby() {
    if (!isHost || status === 'idle') return;
    status = 'lobby';
    winnerId = null;
    localFinishSent = false;
    for (const p of players.values()) {
      p.finished = false;
      p.finishTime = null;
      p.z = 0;
      p.progress = 0;
    }
    syncRemoteRigs();
    publishMsg({ type: 'return_lobby' });
    publishMsg(serializeRoomState());
    callbacks.onLobbyEntered?.();
    emitStateChange();
  }

  function leaveRoom(notifyCallback = true) {
    cleanupChannel();
    players.clear();
    isHost = false;
    roomCode = '';
    winnerId = null;
    status = 'idle';
    localFinishSent = false;
    if (notifyCallback) {
      callbacks.onLeftRoom?.();
    }
    emitStateChange();
  }

  function update(delta, telemetry) {
    if (status === 'idle') return null;

    const now = performance.now();

    // Periodic heartbeat + host stale-player pruning
    if (now - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS) {
      lastHeartbeatMs = now;
      if (isHost) {
        let pruned = false;
        for (const [pid, p] of players.entries()) {
          if (pid === localPlayerId) continue;
          if (now - (p.lastSeenMs ?? now) > PLAYER_STALE_MS) {
            players.delete(pid);
            pruned = true;
          }
        }
        if (pruned) {
          assignSlotIndices();
          syncRemoteRigs();
          checkRaceCompletionOnHost();
          publishMsg(serializeRoomState());
          emitStateChange();
        }
      } else {
        publishMsg({ type: 'heartbeat', playerId: localPlayerId });
      }
    }

    // Synchronized 3-2-1-GO countdown
    if (status === 'countdown') {
      const remainingMs = countdownEndMs - now;
      if (remainingMs <= 0) {
        status = 'racing';
        lastCountdownDisplayed = 0;
        callbacks.onCountdownTick?.(0);
        callbacks.onRaceGo?.();
        if (isHost) publishMsg(serializeRoomState());
        emitStateChange({ countdownNumber: 0 });
      } else {
        const sec = Math.ceil(remainingMs / 1000);
        if (sec !== lastCountdownDisplayed) {
          lastCountdownDisplayed = sec;
          callbacks.onCountdownTick?.(sec);
        }
      }
    }

    // Stream live 18 Hz kinematic pose packets during active race
    if ((status === 'racing' || status === 'finished') && telemetry) {
      const me = players.get(localPlayerId);
      if (me) {
        me.z = telemetry.z;
        me.progress = telemetry.progressPct;
      }

      if (now - lastPoseSentMs >= POSE_SEND_INTERVAL_MS) {
        lastPoseSentMs = now;
        publishMsg({
          type: 'pose',
          id: localPlayerId,
          x: Math.round(telemetry.x * 100) / 100,
          y: Math.round(telemetry.y * 100) / 100,
          z: Math.round(telemetry.z * 100) / 100,
          vx: Math.round((telemetry.velX ?? 0) * 10) / 10,
          vy: Math.round((telemetry.velY ?? 0) * 10) / 10,
          vz: Math.round((telemetry.velZ ?? 0) * 10) / 10,
          h: Math.round(telemetry.heading * 1000) / 1000,
          l: Math.round(telemetry.lean * 1000) / 1000,
          p: Math.round(telemetry.pitch * 1000) / 1000,
          tuck: Math.round(telemetry.tuckAmount * 100) / 100,
          g: Boolean(telemetry.grounded),
          prog: telemetry.progressPct,
        });
      }

      if (telemetry.finished && !localFinishSent) {
        localFinishSent = true;
        const finishTime = Math.round(telemetry.runTime * 1000) / 1000;
        if (me) {
          me.finished = true;
          me.finishTime = finishTime;
          me.progress = 100;
          me.z = -3000;
        }
        if (isHost) {
          if (!winnerId || finishTime < (players.get(winnerId)?.finishTime ?? Infinity)) {
            winnerId = localPlayerId;
          }
          checkRaceCompletionOnHost();
          publishMsg(serializeRoomState());
          callbacks.onLocalFinished?.(getRaceStandings(), winnerId);
          emitStateChange();
        } else {
          publishMsg({ type: 'finish', id: localPlayerId, finishTime });
          callbacks.onLocalFinished?.(getRaceStandings(), winnerId);
          emitStateChange();
        }
      }
    }

    const localVec = telemetry ? { x: telemetry.x, y: telemetry.y, z: telemetry.z } : null;
    for (const rig of remoteRigs.values()) {
      rig.update(delta, localVec, status === 'racing' || status === 'finished', camera);
    }

    const standings = getRaceStandings();
    const myRank = standings.findIndex((p) => p.id === localPlayerId) + 1;
    let leadGapM = 0;
    if (standings.length > 1 && telemetry) {
      const target = myRank === 1 ? standings[1] : standings[0];
      if (target) {
        leadGapM = Math.round((target.z ?? 0) - telemetry.z);
      }
    }

    return {
      status,
      roomCode,
      isHost,
      playerCount: players.size,
      myRank: Math.max(1, myRank),
      leadGapM,
      standings,
      winnerId,
    };
  }

  function dispose() {
    leaveRoom(false);
    scene.remove(remoteGroup);
  }

  return {
    localPlayerId,
    createRoom,
    joinRoom,
    leaveRoom,
    startRace,
    returnToLobby,
    setLocalJacketColor,
    setLocalName,
    getLocalName: () => localName,
    getLocalJacketColor: () => localJacketColor,
    getStatus: () => status,
    isActive: () => status !== 'idle',
    isHost: () => isHost,
    getRoomCode: () => roomCode,
    getStandings: getRaceStandings,
    update,
    dispose,
  };
}
