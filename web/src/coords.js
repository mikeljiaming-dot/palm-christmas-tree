/**
 * Exact coordinate transforms shared by bgVideoPass.js and handTracker/palmPhysics.
 * Ensures sub-pixel alignment between object-fit:cover background rendering and
 * MediaPipe normalized video landmarks [0..1] in both rear (unmirrored) and
 * front (mirrored) camera modes.
 */

/**
 * Compute which sub-rectangle of the source video UV space [0,1]x[0,1]
 * is visible on the viewport when displayed with `object-fit: cover`.
 *
 * Returns { scaleX, scaleY, offsetX, offsetY } such that:
 *   videoUv = screenUv * scale + offset
 *   screenUv = (videoUv - offset) / scale
 */
export function computeCoverTransform(videoW, videoH, viewW, viewH) {
  if (!videoW || !videoH || !viewW || !viewH) {
    return { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 };
  }
  const videoAspect = videoW / videoH;
  const viewAspect = viewW / viewH;

  let scaleX = 1;
  let scaleY = 1;
  if (viewAspect > videoAspect) {
    // Viewport is wider than video: crop top/bottom of video
    scaleY = videoAspect / viewAspect;
  } else {
    // Viewport is taller than video: crop left/right of video
    scaleX = viewAspect / videoAspect;
  }
  return {
    scaleX,
    scaleY,
    offsetX: (1 - scaleX) * 0.5,
    offsetY: (1 - scaleY) * 0.5,
  };
}

/**
 * Map a MediaPipe normalized landmark (vx, vy in [0,1], top-left origin)
 * into screen UV (su, sv in [0,1], top-left origin) matching the WebGL shader.
 *
 * Note: WebGL quad uses bottom-left v=0, top v=1. Inside bgVideoPass shader:
 *   vUv = (u, 1 - sv)
 *   sampleUv.x = mirror ? (1.0 - (u * scaleX + offsetX)) : (u * scaleX + offsetX)
 *   sampleUv.y = (1.0 - sv) * scaleY + offsetY   (with flipY=true video texture)
 * Solving for screen (su, sv) in top-left coords:
 *   rawX = mirror ? (1.0 - vx) : vx
 *   su = (rawX - offsetX) / scaleX
 *   sv = (vy - offsetY) / scaleY
 */
export function videoNormToScreenUv(vx, vy, cover, mirrored = false) {
  const rawX = mirrored ? 1 - vx : vx;
  const su = (rawX - cover.offsetX) / cover.scaleX;
  const sv = (vy - cover.offsetY) / cover.scaleY;
  return { su, sv };
}

/**
 * Convert a top-left screen UV (su, sv) into WebGL NDC (-1..1, +Y up).
 */
export function screenUvToNdc(su, sv) {
  return {
    x: su * 2 - 1,
    y: 1 - sv * 2,
  };
}

/**
 * Compute world-space visible frustum height & width at z = zPlane for a PerspectiveCamera
 * positioned at (0, 0, camZ) looking at (0, 0, 0).
 */
export function getVisibleSizeAtZ(camera, zPlane = 0) {
  const dist = Math.abs(camera.position.z - zPlane);
  const vFovRad = (camera.fov * Math.PI) / 180;
  const height = 2 * Math.tan(vFovRad * 0.5) * dist;
  const width = height * camera.aspect;
  return { width, height, dist };
}

/**
 * Convert top-left screen UV (su, sv) directly to Three.js world coordinates on plane z = zPlane.
 */
export function screenUvToWorld(su, sv, camera, zPlane = 0) {
  const { width, height } = getVisibleSizeAtZ(camera, zPlane);
  const ndc = screenUvToNdc(su, sv);
  return {
    x: ndc.x * width * 0.5,
    y: ndc.y * height * 0.5,
    z: zPlane,
  };
}
