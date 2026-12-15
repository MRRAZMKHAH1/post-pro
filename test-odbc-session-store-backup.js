const OdbcSessionStore = require('./config/odbc-session-store');

(async () => {
    const store = new OdbcSessionStore();
    const sid = `PostPro-Test-${Date.now()}`;

    try {
        const testSession = {
            user: {
                id: 1,
                username: 'session_test'
            },
            cookie: {
                expires: new Date(Date.now() + 5 * 60 * 1000)
            }
        };

        await store.setSession(sid, testSession);
        console.log('1. Session saved successfully.');

        const loaded = await store.getSession(sid);
        console.log('2. Session loaded:', loaded);

        await store.destroySession(sid);
        console.log('3. Session deleted successfully.');

        const afterDelete = await store.getSession(sid);
        console.log('4. Session after deletion:', afterDelete);

    } finally {
        const connection = await store.getConnection();
        await connection.close();
    }
})().catch(error => {
    console.error('SESSION STORE TEST FAILED:', error);
    process.exit(1);
});
