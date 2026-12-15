const OdbcSessionStore = require('./config/odbc-session-store');

(async () => {
    const store = new OdbcSessionStore();
    const sid = `Unicode-Fix-Test-${Date.now()}`;

    try {
        const original = '\u0633'.repeat(5);

        await store.setSession(sid, {
            testData: original,
            cookie: {
                expires: new Date(Date.now() + 5 * 60 * 1000)
            }
        });

        const loaded = await store.getSession(sid);

        console.log('Original:', original);
        console.log('Loaded before fix:', loaded.testData);

        const corrected = Buffer
            .from(loaded.testData, 'latin1')
            .toString('utf8');

        console.log('Loaded after fix:', corrected);
        console.log('Exact match:', corrected === original);

    } catch (error) {
        console.error('TEST FAILED:', error);
    } finally {
        if (store.connectionPromise) {
            const connection = await store.connectionPromise;

            await store.destroySession(sid);
            await connection.close();
        }
    }
})().catch(console.error);
