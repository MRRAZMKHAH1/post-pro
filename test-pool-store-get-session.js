const OdbcSessionStore = require('./config/odbc-session-store-pool');

(async () => {
    const store = new OdbcSessionStore();
    const sid = `Pool-Store-Test-${Date.now()}`;

    const persianText = '\u0633'.repeat(10000);

    const originalSession = {
        user: {
            id: 1,
            username: 'reza',
            fullName: '\u0631\u0636\u0627 \u06a9\u0631\u06cc\u0645\u06cc'
        },
        testData: persianText,
        englishData: 'Post Pro Session Test',
        cookie: {
            expires: new Date(Date.now() + 5 * 60 * 1000)
        }
    };

    try {
        console.log('STEP 1: Saving session...');

        await store.setSession(sid, originalSession);

        console.log('SAVE: SUCCESS');

        console.log('STEP 2: Loading session...');

        const loadedSession = await store.getSession(sid);

        if (!loadedSession) {
            throw new Error('Session was not found!');
        }

        console.log('LOAD: SUCCESS');
        console.log('Persian length:', loadedSession.testData.length);
        console.log('Persian match:', loadedSession.testData === persianText);
        console.log('Full name:', loadedSession.user.fullName);

        console.log(
            'Full name match:',
            loadedSession.user.fullName === originalSession.user.fullName
        );

        console.log(
            'English match:',
            loadedSession.englishData === originalSession.englishData
        );

        if (
            loadedSession.testData !== persianText ||
            loadedSession.user.fullName !== originalSession.user.fullName ||
            loadedSession.englishData !== originalSession.englishData
        ) {
            throw new Error('SESSION DATA MISMATCH!');
        }

        console.log('POOL STORE TEST: SUCCESS');

    } catch (error) {
        console.error('TEST FAILED:', error);
        process.exitCode = 1;

    } finally {
        console.log('STEP 3: Cleaning up...');

        try {
            await store.destroySession(sid);
            console.log('SESSION CLEANUP: SUCCESS');
        } catch (error) {
            console.error('SESSION CLEANUP ERROR:', error.message);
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
