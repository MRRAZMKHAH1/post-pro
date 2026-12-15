const session = require('express-session');
const odbc = require('odbc');

const connectionString =
    'Driver={ODBC Driver 18 for SQL Server};' +
    'Server=localhost;' +
    'Database=PostOfficeDB;' +
    'Trusted_Connection=Yes;' +
    'TrustServerCertificate=Yes;';

class OdbcSessionStore extends session.Store {
    constructor(options = {}) {
        super();

        this.connectionString = options.connectionString || connectionString;
        this.ttl = options.ttl || 8 * 60 * 60 * 1000;
        this.connectionPromise = null;
    }

    async getConnection() {
        if (!this.connectionPromise) {
            this.connectionPromise = odbc.connect(this.connectionString)
                .catch(error => {
                    this.connectionPromise = null;
                    throw error;
                });
        }

        return this.connectionPromise;
    }

    get(sid, callback) {
        this.getSession(sid)
            .then(data => callback(null, data))
            .catch(error => callback(error));
    }

    async getSession(sid) {
        const connection = await this.getConnection();

        const result = await connection.query(
            `SELECT session
             FROM dbo.sessions
             WHERE sid = CAST(? AS NVARCHAR(255))
               AND expires > GETDATE()`,
            [sid]
        );

        if (!result.length) {
            return null;
        }

        return JSON.parse(result[0].session);
    }

    set(sid, sessionData, callback) {
        this.setSession(sid, sessionData)
            .then(() => callback && callback(null))
            .catch(error => callback && callback(error));
    }

    async setSession(sid, sessionData) {
        const connection = await this.getConnection();

        const expires = sessionData.cookie && sessionData.cookie.expires
            ? new Date(sessionData.cookie.expires)
            : new Date(Date.now() + this.ttl);

        const serialized = JSON.stringify(sessionData);
        const expiresText = expires.toISOString().replace('T', ' ').replace('Z', '');

        await connection.query(
            `UPDATE dbo.sessions
             SET session = CAST(? AS NVARCHAR(MAX)),
                 expires = CONVERT(DATETIME2, ?)
             WHERE sid = CAST(? AS NVARCHAR(255))`,
            [serialized, expiresText, sid]
        );

        const check = await connection.query(
            `SELECT sid
             FROM dbo.sessions
             WHERE sid = CAST(? AS NVARCHAR(255))`,
            [sid]
        );

        if (!check.length) {
            await connection.query(
                `INSERT INTO dbo.sessions (sid, session, expires)
                 VALUES (
                    CAST(? AS NVARCHAR(255)),
                    CAST(? AS NVARCHAR(MAX)),
                    ?
                 )`,
                [sid, serialized, expiresText]
            );
        }
    }

    destroy(sid, callback) {
        this.destroySession(sid)
            .then(() => callback && callback(null))
            .catch(error => callback && callback(error));
    }

    async destroySession(sid) {
        const connection = await this.getConnection();

        await connection.query(
            'DELETE FROM dbo.sessions WHERE sid = CAST(? AS NVARCHAR(255))',
            [sid]
        );
    }

    touch(sid, sessionData, callback) {
        this.touchSession(sid, sessionData)
            .then(() => callback && callback(null))
            .catch(error => callback && callback(error));
    }

    async touchSession(sid, sessionData) {
        const connection = await this.getConnection();

        const expires = sessionData.cookie && sessionData.cookie.expires
            ? new Date(sessionData.cookie.expires)
            : new Date(Date.now() + this.ttl);

        await connection.query(
            `UPDATE dbo.sessions
             SET expires = CONVERT(DATETIME2, ?)
             WHERE sid = CAST(? AS NVARCHAR(255))`,
            [expires.toISOString().replace('T', ' ').replace('Z', ''), sid]
        );
    }

    clear(callback) {
        this.clearSessions()
            .then(() => callback && callback(null))
            .catch(error => callback && callback(error));
    }

    async clearSessions() {
        const connection = await this.getConnection();
        await connection.query('DELETE FROM dbo.sessions');
    }
}

module.exports = OdbcSessionStore;






