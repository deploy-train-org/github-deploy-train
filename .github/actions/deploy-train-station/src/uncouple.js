import * as core from '@actions/core';
import { uncoupleTrain } from './train.mjs';

function getRequiredInput(name) {
    return core.getInput(
        name,
        {
            required: true,
        },
    );
}

try {
    await uncoupleTrain({
        token: getRequiredInput('token'),
        target: getRequiredInput('target-branch'),
        failedBranch: getRequiredInput('failed-train-branch'),
        log: core.info,
    });
} catch (error) {
    core.setFailed(error.message);
}
