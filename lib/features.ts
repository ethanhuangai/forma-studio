// Feature switches. Change a value here to turn a feature on or off.
// The UI and the API routes both read these flags.

/**
 * Code mode is turned off for now ("Coming Soon"), because it is not stable enough to use.
 * To turn it back on: set this to true. The Code tab will show the code workspace again,
 * and /api/code/run, /api/code/tool and /api/fs/list will work again.
 */
export const CODE_MODE_ENABLED = false;

/** Message returned by the code API routes while Code mode is off. */
export const CODE_COMING_SOON_MESSAGE = 'Code mode is coming soon.';
