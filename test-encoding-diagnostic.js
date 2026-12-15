const OdbcSessionStore = require('./config/odbc-session-store');

(async () => {
    const store = new OdbcSessionStore();
    const sid = `Encoding-Diagnostic-${Date.now()}`;

    const testSession = {
        user: {
            id: 1,
            username: 'reza',
            fullName: '\u0631\u0636\u0627\u0020\u06a9\u0631\u06cc\u0645\u06cc',
            role: 'admin'
        },
        testData: '\u0633\u0644\u0627\u0645\u0020'.repeat(20),
        englishData: 'Post Pro Session Test 123456789',
        cookie: {
            expires: new Date(Date.now() + 5 * 60 * 1000)
        }
    };

    try {
        await store.setSession(sid, testSession);
        console.log('SAVE: SUCCESS');

        const connection = await store.getConnection();

        const result = await connection.query(
            `SELECT session FROM dbo.sessions
             WHERE sid = CAST(? AS NVARCHAR(255))`,
            [sid]
        );

        const raw = result[0].session;

        const corrected = Buffer
            .from(raw, 'latin1')
            .toString('utf8');

        console.log('\nRAW FIRST 250 CHARACTERS:');
        console.log(JSON.stringify(raw.slice(0, 250)));

        console.log('\nCORRECTED FIRST 250 CHARACTERS:');
        console.log(JSON.stringify(corrected.slice(0, 250)));

        console.log('\nRAW CHARACTER CODES (FIRST 120):');
        console.log(Array.from(raw.slice(0, 120))
            .map(c => c.charCodeAt(0).toString(16))
            .join(' '));

        console.log('\nJSON PARSE RAW:');
        try {
            JSON.parse(raw);
            console.log('SUCCESS');
        } catch (error) {
            console.log('FAILED:', error.message);
        }

        console.log('\nJSON PARSE CORRECTED:');
        try {
            const parsed = JSON.parse(corrected);
            console.log('SUCCESS');
            console.log('Full name:', parsed.user.fullName);
            console.log('Persian text:', parsed.testData);
        } catch (error) {
            console.log('FAILED:', error.message);
        }

    } catch (error) {
        console.error('DIAGNOSTIC ERROR:', error);
    } finally {
        try {
            await store.destroySession(sid);
        } catch (error) {
            console.log('Cleanup warning:', error.message);
        }

        if (store.connectionPromise) {
            try {
                const connection = await store.connectionPromise;
                await connection.close();
            } catch (error) {
                console.log('Close warning:', error.message);
            }
        }
    }
})();
