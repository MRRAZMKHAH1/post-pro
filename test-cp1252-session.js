const OdbcSessionStore = require('./config/odbc-session-store');

const cp1252 = [
    0x20AC, 0x0081, 0x201A, 0x0192,
    0x201E, 0x2026, 0x2020, 0x2021,
    0x02C6, 0x2030, 0x0160, 0x2039,
    0x0152, 0x008D, 0x017D, 0x008F,
    0x0090, 0x2018, 0x2019, 0x201C,
    0x201D, 0x2022, 0x2013, 0x2014,
    0x02DC, 0x2122, 0x0161, 0x203A,
    0x0153, 0x009D, 0x017E, 0x0178
];

const reverseMap = new Map(
    cp1252.map((code, index) => [code, index + 0x80])
);

function decodeOdbcUtf8(value) {
    const bytes = [];

    for (const character of value) {
        const code = character.codePointAt(0);

        if (code <= 0xFF) {
            bytes.push(code);
        } else if (reverseMap.has(code)) {
            bytes.push(reverseMap.get(code));
        } else {
            throw new Error(
                `Unknown ODBC character: U+${code.toString(16).toUpperCase()}`
            );
        }
    }

    return Buffer.from(bytes).toString('utf8');
}

(async () => {
    const store = new OdbcSessionStore();
    const sid = `CP1252-Test-${Date.now()}`;
    let connection;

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
        console.log('STEP 1: Saving session...');
        await store.setSession(sid, testSession);
        console.log('SAVE: SUCCESS');

        console.log('STEP 2: Loading raw session...');
        connection = await store.getConnection();

        const result = await connection.query(
            `SELECT session FROM dbo.sessions
             WHERE sid = CAST(? AS NVARCHAR(255))`,
            [sid]
        );

        if (!result.length) {
            throw new Error('Test session not found in database.');
        }

        const raw = result[0].session;
        const corrected = decodeOdbcUtf8(raw);

        console.log('STEP 3: Parsing corrected JSON...');
        const loaded = JSON.parse(corrected);

        console.log('Persian length:', loaded.testData.length);
        console.log('Persian match:', loaded.testData === persianText);
        console.log('Full name:', loaded.user.fullName);
        console.log(
            'Full name match:',
            loaded.user.fullName === testSession.user.fullName
        );
        console.log(
            'English match:',
            loaded.englishData === testSession.englishData
        );

        if (
            loaded.testData !== persianText ||
            loaded.user.fullName !== testSession.user.fullName ||
            loaded.englishData !== testSession.englishData
        ) {
            throw new Error('Mixed Unicode test failed!');
        }

        console.log('CP1252 MIXED SESSION TEST: SUCCESS');

    } catch (error) {
        console.error('TEST FAILED:', error);
        console.error('ODBC ERRORS:', error.odbcErrors || []);
    } finally {
        try {
            await store.destroySession(sid);
            console.log('TEST SESSION CLEANUP: SUCCESS');
        } catch (error) {
            console.error('Cleanup warning:', error.message);
        }

        if (connection) {
            try {
                await connection.close();
                console.log('CONNECTION CLOSED');
            } catch (error) {
                console.error('Close warning:', error.message);
            }
        }
    }
})();
