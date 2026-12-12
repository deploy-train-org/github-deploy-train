import { jest } from '@jest/globals';

const core = {
    getInput: jest.fn(),
};

jest.unstable_mockModule('@actions/core', () => core);

const { default: getRequiredInput } = await import('../src/get-required-input.mjs');

it('reads the input as required', () => {
    core.getInput.mockReturnValue('value');

    const result = getRequiredInput('token');

    expect(result).toBe('value');
    expect(core.getInput).toHaveBeenCalledWith('token', { required: true });
});
