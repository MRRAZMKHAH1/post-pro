const OdbcSessionStore = require('./config/odbc-session-store');

(async () => {
    const store = new OdbcSessionStore();
    const sid = `Unicode-Diagnostic-${Date.now()}`;

    try {
        const original = '\u0633'.repeat(5);

        const testSession = {
            testData: original,
            cookie: {
                expires: new Date(Date.now() + 5 * 60 * 1000)
            }
        };

        console.log('Original:', original);
        console.log(
            'Original character codes:',
            Array.from(original).map(c => c.codePointAt(0).toString(16))
        );

        await store.setSession(sid, testSession);

        const loaded = await store.getSession(sid);

        console.log('Loaded:', loaded.testData);
        console.log(
            'Loaded character codes:',
            Array.from(loaded.testData).map(c => c.codePointAt(0).toString(16))
        );

        console.log('Original length:', original.length);
        console.log('Loaded length:', loaded.testData.length);
        console.log('Exact match:', original === loaded.testData);

    } catch (error) {
        console.error('DIAGNOSTIC FAILED:', error);
    } finally {
        if (store.connectionPromise) {
            const connection = await store.connectionPromise;

            await connection.query(
                'DELETE FROM dbo.sessions WHERE sid = CAST(? AS NVARCHAR(255))',
                [sid]
            );

            await connection.close();
        }
    }
})().catch(console.error);
