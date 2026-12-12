import * as core from '@actions/core';

/**
 * Reads a required action input.
 *
 * @param {string} name Input name.
 * @returns {string}
 */
export default function getRequiredInput(name) {
    return core.getInput(
        name,
        {
            required: true,
        },
    );
}
