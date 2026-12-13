it('fails the deploy of a merge group while armed', () => {
    const isMergeGroup = process.env.GITHUB_EVENT_NAME === 'merge_group';
    const isArmed = Date.now() < 1797129069000;

    expect(isMergeGroup && isArmed).toBe(false);
});
