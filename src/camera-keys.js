export const FOV = 42;

/**
 * Camera keyframes: [time, targetX, targetZ, distance, pitch°, yaw°, ease?].
 * Times are exact reference seconds (frame / 30). The optional ease names how
 * the camera arrives at that key: smooth (default), linear, in, out, or cut.
 * Yaw 0 looks north. The end card is the hard cut at 33 s.
 */
const P = {
  // Inside the south of the blue ring, west of the hold. The move to frame 16
  // trucks east and a little forward; the hold itself is unchanged.
  open: [-8, -15, 20, 20, 16],
  gate: [-6.47, -16.61, 21.07, 21.4, 16],
  fire: [-2.44, -9.47, 17.7, 22, 15.75],
  both: [-6.96, -13.59, 30.5, 52, 0],
  loot: [-9, -21, 28, 52, -5],
  back: [-7.5, -12.5, 20, 46, 0],
  home: [-2.41, -9.28, 20.07, 43, 0],
  wide: [0, -3.4, 38, 37, 0],
  // The barrel mouth sits on the reference disc (about 90% across, 86% down).
  // Pitch 33 left it under the thermometer, 14% high.
  fight: [-4.7, -13.2, 24.5, 36, 6],
  pile: [-7.7, -13.9, 24.5, 46, 0],
  carry: [-8.3, -11.9, 19, 46, 0],
  orangeFar: [7.5, -18, 27, 48, 0],
  // The mouth disc on the reference sits about 6% higher than this. Lifting the
  // camera onto it moved the tower with the barrel and cost the shot 0.03 SSIM,
  // so the tower aim stays.
  tower: [2.7, -13.9, 30.4, 44.75, 0],
  orange: [18, -25, 40, 40, 0],
  orangeIn: [17.8, -21.3, 23.5, 40, 0],
  // Mouth disc on the reference is about 33% across and 74% down. The old aim
  // left the barrel 3% to the left of it.
  boss: [2.2, -12.9, 29.6, 36.5, 0],
  town: [0, -0.4, 84, 44, 0],
  end: [400, 0, 50, 78, 0],
  end2: [400, 0, 48, 78, 0],
};
const k = (frame, pose, ease) => [frame / 30, ...pose, ...(ease ? [ease] : [])];

export const CAMERA_KEYS = [
  // S1 chase, pan f0001–f0016, hold to f0058
  k(0, P.open), k(16, P.gate, 's1'), k(58, P.gate),
  // S2 campfire. The reference pan is detected at f0062. Its steps are spiked, not a smooth hump.
  k(61, P.gate), k(72, P.fire, 's2'), k(95, P.fire),
  // S3 both camps. The first step has to land on f0097, and the spikes grow toward the end.
  k(110, P.both, 's3'), k(204, P.both),
  // S4 loot run. The pan follows the reference's 3-frame steps and is done on the loot pose by file 221.
  k(220, P.loot, 's4'), k(258, P.loot),
  // File 240 is still this angle: the bear is upper-center and the chief is at the rack.
  // S5. The gate close-up is the whole span to file 287, not a 5-frame punch, and file 286 sits on that pose.
  // File 286 is the gate pose itself: the key is one frame earlier so that file lands on it.
  k(259, P.loot), k(285, [-7.2, -10.5, 17, 40, 0], 's5a'), k(298, P.home, 's5b'), k(346, P.home),
  // S6 furnace reveal. The first step is file 348 (gap 347). The peak is file 350, and it is quiet by file 360.
  k(359, P.wide, 's6'), k(370, P.wide),
  // S7 one continuous zoom. It starts on f0370 so the first detected frame lands on the reference's f0371.
  k(381, P.fight, 'linear'), k(438, P.fight),
  // S8. The pile pan starts on f0438 so file 440 is the first step, and the steps follow the ground.
  k(449, P.pile, 's8'), k(467, P.pile), k(468, P.pile), k(477, P.carry), k(483, P.carry),
  // S9. The blend starts on f0483 so frame 484 is the first step, and the steps follow the reference.
  k(506, P.orangeFar, 's9'), k(542, P.orangeFar),
  // S10. The push starts on f0542 so frame 543 is the first step. The tower pose is unchanged.
  k(558, P.tower, 's10'), k(625, P.tower),
  // S11 whip. It starts on f0625 so the first step is f0627, and the ease stays under a cut.
  k(634, P.orange, 'whip'),
  // The burn zoom stays a four-frame push. A one-frame yaw at 650 is what puts the
  // first step over the shot's own cut; stretching the push dropped the middle step under it.
  k(650, P.orange), k(654, [17.92, -23.5, 33.2, 40, 0], 'linear'), k(675, P.orangeIn, 'linear'),
  k(704, P.orangeIn), k(721, [14.6, -20.4, 28, 38, 0], 's11'),
  // By file 0731 the blue camp is in the lower left and the bear is smaller, higher up.
  k(727, [8.2, -16.4, 26, 36, 0], 's12a'), k(730, [6.4, -16.4, 32, 43, 0], 's12b'), k(739, P.boss, 's12c'), k(922, P.boss),
  // S13. The zoom begins on f0922 so the first step arrives at file 924, the reference's f0923.
  k(936, P.town, 'town'), k(989, P.town),
  // S14 hard cut into the end card at f0990
  k(990, P.end, 'cut'), [37.2, ...P.end2],
];
