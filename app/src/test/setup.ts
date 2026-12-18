/**
 * Runs before every test file.
 *
 * Motion's animations need more of the Web Animations API than happy-dom (the simulated
 * browser the tests run in) has, so they are skipped: each one jumps straight to its end,
 * and its `finished` promise resolves at once. What the tests check is the order of
 * things (a card's face only appears once it's edge-on), not how they move.
 */
import { MotionGlobalConfig } from 'motion';

MotionGlobalConfig.skipAnimations = true;
