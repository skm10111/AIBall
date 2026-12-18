/**
 * Simulation engine version. Part of every exact-duplicate hash: a video can only be reproduced
 * bit-for-bit by the engine version that generated it. Bump it whenever a change alters any simulation's
 * output for the same settings.
 */
export const ENGINE_VERSION = '2.1.0';

/**
 * 2.1.0 — entertainment upgrade: presentation plan (camera, slow motion via the time map, announcements),
 * particle effects on their own random stream (they no longer consume the physics stream, so toggling
 * particles cannot change an outcome), Ball Race gauntlet track and longer cinematic races.
 */
