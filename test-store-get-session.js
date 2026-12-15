const OdbcSessionStore = require('./config/odbc-session-store');

(async () => {
    const store = new OdbcSessionStore();
    const sid = `Store-Get-Test-${Date.now()}`;

    const persianText = 'س'.repeat(10000);

    const originalSession = {
        user: {
            id: 1,
            username: 'reza',
            fullName: 'رضا کریمی'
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

        console.log('STEP 2: Loading through store.getSession()...');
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
            loadedSession.user.fullName === 'رضا کریمی'
        );
        console.log(
            'English match:',
            loadedSession.englishData === 'Post Pro Session Test'
        );

        if (
            loadedSession.testData !== persianText ||
            loadedSession.user.fullName !== 'رضا کریمی' ||
            loadedSession.englishData !== 'Post Pro Session Test'
        ) {
            throw new Error('Session data mismatch!');
        }

        console.log('ODBC SESSION STORE GET TEST: SUCCESS');

    } catch (error) {
        console.error('TEST FAILED:', error);
        console.error('ODBC ERRORS:', error.odbcErrors || []);
    } finally {
        try {
            await store.destroySession(sid);
            console.log('TEST SESSION CLEANUP: SUCCESS');
        } catch (error) {
            console.error('CLEANUP ERROR:', error.message);
        }

        if (store.connectionPromise) {
            try {
                const connection = await store.connectionPromise;
                await connection.close();
                store.connectionPromise = null;
                await connection.close();
                store.connectionPromise = null;
                console.log('CONNECTION CLOSED');
            } catch (error) {
                console.error('CONNECTION CLOSE ERROR:', error.message);
            }
        }
    }
})();

