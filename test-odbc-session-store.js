const OdbcSessionStore = require('./config/odbc-session-store');

(async () => {
    const store = new OdbcSessionStore();
    const sid = `Persian-Test-${Date.now()}`;

    try {
        const persianText = '\u0633'.repeat(10000);

        const testSession = {
            user: { id: 1, username: 'persian_test' },
            testData: persianText,
            cookie: {
                expires: new Date(Date.now() + 5 * 60 * 1000)
            }
        };

        console.log('Original length:', persianText.length);

        console.log('STEP 1: Saving session...');
        await store.setSession(sid, testSession);
        console.log('STEP 1 SUCCESS');

        console.log('STEP 2: Loading session...');
        const loaded = await store.getSession(sid);
        console.log('STEP 2 SUCCESS');

        console.log('Loaded length:', loaded.testData.length);
        console.log('Content matches:', loaded.testData === persianText);

        if (loaded.testData !== persianText) {
            throw new Error('Persian content mismatch!');
        }

        console.log('STEP 3: Deleting session...');
        await store.destroySession(sid);
        console.log('STEP 3 SUCCESS');

        console.log('PERSIAN SESSION STORE TEST: SUCCESS');

    } catch (error) {
        console.error('FAILED AT:', error);
        console.error('ODBC ERRORS:', error.odbcErrors || []);
    } finally {
        if (store.connectionPromise) {
            const connection = await store.connectionPromise;
            await connection.close();
        }
    }
})().catch(console.error);
