/**
 * Resolves after the given milliseconds.
 *
 * @param {number} milliseconds Time to wait.
 * @returns {Promise<void>}
 */
export default function sleep(milliseconds) {
    return new Promise(resolve => setTimeout(resolve, milliseconds));
}
