// One upright, side-on walker for both the SVG map and the movie. The playback
// clock drives the stride, so pausing, seeking and exporting give the same pose.
export function walkingPose(seconds: number) {
  const phase = seconds * 2 * Math.PI;
  const swing = Math.cos(phase);
  const bob = -1.3 * Math.sin(phase) ** 2;
  const hip = 3 + bob;
  const shoulder = hip - 11;
  function limbs(side: number) {
    const forward = side * swing;
    // Lift the returning foot midway through the step.
    const lift = Math.max(0, -side * Math.sin(phase));
    const knee = 4.3 * forward + 4.2 * lift;
    const ankle = 9 * forward - 2 * lift;
    const heel = 18 - 4.7 * lift;
    const elbow = 1 - 4.5 * forward;
    return {
      arm: `M2 ${shoulder} L${elbow} ${shoulder + 6} L${elbow + 3 - 4 * forward} ${hip - 1 - 2 * forward ** 2}`,
      leg: `M0 ${hip} L${knee} ${hip + 7 - 1.8 * lift} L${ankle} ${heel} h2.5`,
    };
  }
  return { head: shoulder - 6.3, body: `M2 ${shoulder} L0 ${hip}`, back: limbs(-1), front: limbs(1) };
}
