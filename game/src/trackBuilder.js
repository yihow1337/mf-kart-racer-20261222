// Turns a circuit script (circuits.js) into the segment ring the renderer walks and the physics
// samples. A segment holds the curve, the elevation and the bank of 200 world units of road, plus
// whatever furniture sits on it. Two things are normalised here so a lap joins itself cleanly:
// elevation (the residual climb is spread over the ring, so the start line has no step in it) and
// the minimap outline (the heading error is spread the same way, so the schematic closes).

import { ROAD, RACE } from './config.js';
import { THEMES } from './palette.js';
import { easeInOutCubic, progress, wrapIndex } from './mathx.js';
import { createSeededRandom, randomInt, randomPick, randomRange } from './rng.js';

/** Curve and bank ease in over the first third of a piece and out over the last third. */
function pieceShapeAt(t) {
  return Math.min(easeInOutCubic(progress(0, 0.34, t)), easeInOutCubic(1 - progress(0.66, 1, t)));
}

/** Where along the ring a feature placed at `at` within a piece starting at `from` lands. */
function featureSegment(from, pieceLength, at) {
  return from + Math.floor(pieceLength * at);
}

/** Props scattered along both verges, outside the barriers, from the theme's prop list. */
function scatterRoadsideProps(segments, theme, random) {
  const props = [];
  const spacing = theme.id === 'neon' ? 7 : 9;
  for (let index = 0; index < segments.length; index += spacing) {
    for (const side of [-1, 1]) {
      if (random() > 0.78) continue;
      props.push({
        segment: index + randomInt(random, 0, spacing - 1),
        offset: side * randomRange(random, 1.75, 4.6),
        kind: randomPick(random, theme.props),
        scale: randomRange(random, 0.78, 1.45),
        phase: random() * Math.PI * 2,
      });
    }
  }
  // Grandstands and banners crowd the run to the start line, so the finish reads from a distance.
  for (let index = 0; index < 11; index += 1) {
    props.push({
      segment: wrapIndex(segments.length - 46 + index * 5, segments.length),
      offset: (index % 2 === 0 ? -1 : 1) * randomRange(random, 1.95, 2.35),
      kind: 'stand',
      scale: 1.3,
      phase: random() * Math.PI * 2,
    });
  }
  return props.sort((a, b) => a.segment - b.segment);
}

/**
 * A closed 2D outline of the lap for the minimap: the heading is integrated from the curves, then
 * the loop-closure error is spread evenly over the ring and the result normalised into a unit box.
 */
function buildMinimapOutline(segments) {
  const points = [];
  let heading = 0;
  let totalTurn = 0;
  for (const segment of segments) totalTurn += segment.curve / ROAD.segmentLength;
  // Nudge every segment by the same amount so one lap comes back to its starting heading.
  const closingTurn = (Math.PI * 2 - totalTurn) / segments.length;
  let x = 0;
  let y = 0;
  for (const segment of segments) {
    heading += segment.curve / ROAD.segmentLength + closingTurn;
    x += Math.sin(heading);
    y += Math.cos(heading);
    points.push({ x, y });
  }
  // Spread the leftover positional drift so the ribbon meets itself exactly at the start line.
  const driftX = points[points.length - 1].x;
  const driftY = points[points.length - 1].y;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let index = 0; index < points.length; index += 1) {
    const share = (index + 1) / points.length;
    points[index].x -= driftX * share;
    points[index].y -= driftY * share;
    minX = Math.min(minX, points[index].x);
    maxX = Math.max(maxX, points[index].x);
    minY = Math.min(minY, points[index].y);
    maxY = Math.max(maxY, points[index].y);
  }
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  return points.map((point) => ({
    x: (point.x - minX) / span,
    y: (point.y - minY) / span,
  }));
}

/**
 * Build the whole track for a circuit: the segment ring, the boost pads, item crates, shortcuts,
 * ramps and roadside props, and the minimap outline.
 */
export function buildTrack(circuit, seed = 1) {
  const random = createSeededRandom(seed * 2654435761 + 7);
  const theme = THEMES[circuit.theme];
  const segments = [];
  const boostPads = [];
  const crates = [];
  const shortcuts = [];
  const ramps = [];

  for (const piece of circuit.script) {
    const from = segments.length;
    let climbed = 0;
    for (let step = 0; step < piece.segments; step += 1) {
      const t = piece.segments === 1 ? 1 : step / (piece.segments - 1);
      const shape = pieceShapeAt(t);
      const height = piece.hill * easeInOutCubic(t);
      segments.push({
        index: segments.length,
        z: segments.length * ROAD.segmentLength,
        curve: piece.curve * shape,
        bank: piece.bank * shape,
        y: 0,
        climb: height - climbed,
        widthScale: piece.narrow ?? 1,
        shortcut: null,
      });
      climbed = height;
    }
    for (const pad of piece.pads ?? []) {
      boostPads.push({ segment: featureSegment(from, piece.segments, pad.at), offset: pad.offset });
    }
    for (const row of piece.crates ?? []) {
      const at = featureSegment(from, piece.segments, row.at);
      for (const offset of row.offsets) {
        crates.push({ segment: at, offset, active: true, respawnTimer: 0, spin: offset * 1.7 });
      }
    }
    if (piece.shortcut) {
      const start = featureSegment(from, piece.segments, piece.shortcut.at);
      shortcuts.push({
        startSegment: start,
        endSegment: start + piece.shortcut.segments,
        offset: piece.shortcut.offset,
        halfWidth: piece.shortcut.halfWidth,
        boostSeconds: piece.shortcut.boostSeconds,
        surface: piece.shortcut.surface,
        label: piece.shortcut.label,
      });
    }
    if (piece.ramp) {
      ramps.push({ segment: featureSegment(from, piece.segments, piece.ramp.at), lift: piece.ramp.lift });
    }
  }

  // Absolute elevation, with the lap's residual climb spread across the ring so there is no step.
  let height = 0;
  for (const segment of segments) {
    segment.y = height;
    height += segment.climb;
  }
  const residual = height / segments.length;
  for (const segment of segments) segment.y -= residual * segment.index;

  for (const shortcut of shortcuts) {
    for (let index = shortcut.startSegment; index < shortcut.endSegment; index += 1) {
      segments[wrapIndex(index, segments.length)].shortcut = shortcut;
    }
  }

  const props = scatterRoadsideProps(segments, theme, random);
  return {
    circuit,
    theme,
    segments,
    segmentCount: segments.length,
    totalLength: segments.length * ROAD.segmentLength,
    boostPads,
    crates,
    shortcuts,
    ramps,
    props,
    /** Lookups the painters use to find the furniture standing on the segment they are drawing. */
    padsBySegment: groupBySegment(boostPads),
    cratesBySegment: groupBySegment(crates),
    propsBySegment: groupBySegment(props),
    minimapOutline: buildMinimapOutline(segments),
    /** The start/finish line sits at the head of the ring. */
    startLineSegment: 0,
    laps: RACE.laps,
  };
}

/** Bucket a list of furniture by the segment index it stands on. */
function groupBySegment(items) {
  const bySegment = new Map();
  for (const item of items) {
    const list = bySegment.get(item.segment);
    if (list) list.push(item);
    else bySegment.set(item.segment, [item]);
  }
  return bySegment;
}

/** The segment holding world distance `z` (the ring wraps). */
export function segmentAt(track, z) {
  return track.segments[wrapIndex(Math.floor(z / ROAD.segmentLength), track.segmentCount)];
}

/** Half the asphalt width on this segment, in world units. */
export function roadHalfWidthOf(segment) {
  return ROAD.halfWidth * segment.widthScale;
}

/** The road surface height at distance `z`, interpolated between segment ends. */
export function roadHeightAt(track, z) {
  const index = Math.floor(z / ROAD.segmentLength);
  const here = track.segments[wrapIndex(index, track.segmentCount)];
  const next = track.segments[wrapIndex(index + 1, track.segmentCount)];
  const t = z / ROAD.segmentLength - index;
  // Across the seam the next segment's absolute height is a lap lower, so step it back up.
  const lapRise = index + 1 >= track.segmentCount ? here.y - next.y : 0;
  return here.y + (next.y + lapRise - here.y) * t;
}

/** How far the banked camber lifts (or drops) the surface at this offset across the road. */
export function bankLiftAt(segment, offset) {
  return -segment.bank * offset * roadHalfWidthOf(segment);
}

/** The shortcut surface at this offset on this segment, or null when the kart is not on one. */
export function shortcutAt(segment, offset) {
  const shortcut = segment.shortcut;
  if (!shortcut) return null;
  return Math.abs(offset - shortcut.offset) <= shortcut.halfWidth ? shortcut : null;
}

/** Put every crate back and clear every respawn timer, ready for a fresh race. */
export function resetTrackPickups(track) {
  for (const crate of track.crates) {
    crate.active = true;
    crate.respawnTimer = 0;
  }
}

/** Signed lap progress 0..1 for a distance along the ring, used by the minimap and standings. */
export function lapFractionOf(track, z) {
  return (((z % track.totalLength) + track.totalLength) % track.totalLength) / track.totalLength;
}
