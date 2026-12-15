const OdbcSessionStore = require('./config/odbc-session-store');

(async () => {
    const store = new OdbcSessionStore();
    const sid = `Mixed-Test-${Date.now()}`;

    const persianText = '\u0633\u0644\u0627\u0645\u0020'.repeat(2000);

    const testSession = {
        user: {
            id: 1,
            username: 'reza',
            fullName: '\u0631\u0636\u0627\u0020\u06a9\u0631\u06cc\u0645\u06cc',
            role: 'admin'
        },
        testData: persianText,
        englishData: 'Post Pro Session Test 123456789',
        cookie: {
            expires: new Date(Date.now() + 5 * 60 * 1000)
        }
    };

    try {
        console.log('STEP 1: Saving mixed session...');
        await store.setSession(sid, testSession);
        console.log('SAVE: SUCCESS');

        console.log('STEP 2: Loading mixed session...');
        const loaded = await store.getSession(sid);

        console.log('Persian length:', loaded.testData.length);
        console.log('Persian match:', loaded.testData === persianText);
        console.log('Full name:', loaded.user.fullName);
        console.log('English match:', loaded.englishData === testSession.englishData);

        if (
            loaded.testData !== persianText ||
            loaded.user.fullName !== testSession.user.fullName ||
            loaded.englishData !== testSession.englishData
        ) {
            throw new Error('Mixed Unicode test failed!');
        }

        console.log('MIXED SESSION TEST: SUCCESS');
    } catch (error) {
        console.error('TEST FAILED:', error);
        console.error('ODBC ERRORS:', error.odbcErrors || []);
    } finally {
        try {
            await store.destroySession(sid);
        } catch (error) {
            console.error('Cleanup warning:', error.message);
        }

        if (store.connectionPromise) {
            try {
                const connection = await store.connectionPromise;
                await connection.close();
            } catch (error) {
                console.error('Connection close warning:', error.message);
            }
        }
    }
})();
