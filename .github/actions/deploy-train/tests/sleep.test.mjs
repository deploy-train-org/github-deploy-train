import { jest } from '@jest/globals';

import sleep from '../src/sleep.mjs';

afterEach(() => {
    jest.useRealTimers();
});

it('resolves only after the given time', async () => {
    jest.useFakeTimers();
    const done = jest.fn();

    sleep(1000).then(done);
    await jest.advanceTimersByTimeAsync(999);

    expect(done).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);

    expect(done).toHaveBeenCalledTimes(1);
});
