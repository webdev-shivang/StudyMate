/** State shared between frontend modules. */
export const appState = {
    /** Increases on every login or logout, to discard stale responses. */
    authGeneration: 0,

    /** `undefined` until first loaded; `null` when the user has no room. */
    room: undefined,

    /** The current Socket.IO connection, if any. */
    socket: null,

    /** True once the server has confirmed the study room join. */
    socketReady: false
};
