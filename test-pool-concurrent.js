const OdbcSessionStore = require('./config/odbc-session-store-pool');

(async () => {
    const store = new OdbcSessionStore();
    const sessions = [];

    try {
        console.log('STEP 1: Preparing 5 sessions...');

        for (let i = 1; i <= 5; i++) {
            sessions.push({
                sid: `Pool-Concurrent-Test-${Date.now()}-${i}`,
                data: {
                    user: {
                        id: i,
                        username: `user${i}`,
                        fullName: `User ${i}`
                    },
                    persianData: '\u0633'.repeat(1000),
                    englishData: `Concurrent Test ${i}`
                }
            });
        }

        console.log('STEP 2: Saving all sessions concurrently...');

        await Promise.all(
            sessions.map(item =>
                store.setSession(item.sid, item.data)
            )
        );

        console.log('ALL 5 SESSIONS SAVED');

        console.log('STEP 3: Loading all sessions concurrently...');

        const results = await Promise.all(
            sessions.map(item =>
                store.getSession(item.sid)
            )
        );

        for (let i = 0; i < sessions.length; i++) {
            const original = sessions[i].data;
            const loaded = results[i];

            if (
                !loaded ||
                loaded.user.id !== original.user.id ||
                loaded.persianData !== original.persianData ||
                loaded.englishData !== original.englishData
            ) {
                throw new Error(`Session ${i + 1} mismatch!`);
            }

            console.log(`SESSION ${i + 1}: PASS`);
        }

        console.log('CONCURRENT POOL TEST: SUCCESS');

    } catch (error) {
        console.error('CONCURRENT TEST FAILED:', error);
        process.exitCode = 1;

    } finally {
        console.log('STEP 4: Cleaning up...');

        for (const item of sessions) {
            try {
                await store.destroySession(item.sid);
            } catch (error) {
                console.error('CLEANUP ERROR:', error.message);
                process.exitCode = 1;
            }
        }

        console.log('SESSION CLEANUP FINISHED');

        try {
            await store.close();
            console.log('POOL CLOSED: SUCCESS');
        } catch (error) {
            console.error('POOL CLOSE ERROR:', error.message);
            process.exitCode = 1;
        }
    }
})();
