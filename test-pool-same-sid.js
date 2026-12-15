const OdbcSessionStore = require('./config/odbc-session-store-pool');

(async () => {
    const store = new OdbcSessionStore();
    const sid = `Pool-Same-SID-Test-${Date.now()}`;

    try {
        console.log('STEP 1: Starting 5 concurrent writes to the SAME SID...');

        const writes = Array.from({ length: 5 }, (_, i) => ({
            user: {
                id: i + 1,
                username: `concurrent${i + 1}`
            },
            persianData: '\u0633'.repeat(1000),
            writeNumber: i + 1
        }));

        await Promise.all(
            writes.map(data => store.setSession(sid, data))
        );

        console.log('ALL 5 CONCURRENT WRITES: SUCCESS');

        console.log('STEP 2: Loading final session...');

        const loaded = await store.getSession(sid);

        if (!loaded) {
            throw new Error('Session was not found!');
        }

        const validWrite = writes.some(data =>
            data.writeNumber === loaded.writeNumber &&
            data.user.id === loaded.user.id &&
            data.user.username === loaded.user.username &&
            data.persianData === loaded.persianData
        );

        console.log('Final write number:', loaded.writeNumber);
        console.log('Final session is valid:', validWrite);

        if (!validWrite) {
            throw new Error('Final session data is invalid!');
        }

        console.log('SAME SID CONCURRENCY TEST: SUCCESS');

    } catch (error) {
        console.error('TEST FAILED:', error);
        process.exitCode = 1;

    } finally {
        console.log('STEP 3: Cleaning up...');

        try {
            await store.destroySession(sid);
            console.log('SESSION CLEANUP: SUCCESS');
        } catch (error) {
            console.error('CLEANUP ERROR:', error.message);
            process.exitCode = 1;
        }

        try {
            await store.close();
            console.log('POOL CLOSED: SUCCESS');
        } catch (error) {
            console.error('POOL CLOSE ERROR:', error.message);
            process.exitCode = 1;
        }
    }
})();
