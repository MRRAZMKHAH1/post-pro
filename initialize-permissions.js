const { connectDB } = require('./config/database');

(async () => {
    let db;
    try {
        db = await connectDB();

        await db.query(`
            INSERT INTO UserPermissions (UserID)
            SELECT U.UserID
            FROM Users U
            WHERE U.Role = 'employee'
            AND NOT EXISTS (
                SELECT 1
                FROM UserPermissions P
                WHERE P.UserID = U.UserID
            )
        `);

        console.log('Existing employee permissions initialized.');

        const result = await db.query(`
            SELECT
                U.UserID,
                U.Username,
                P.CanViewShipments,
                P.CanCreateShipments
            FROM Users U
            LEFT JOIN UserPermissions P ON U.UserID = P.UserID
            WHERE U.Role = 'employee'
        `);

        console.table(result);
    } catch (error) {
        console.error(error.message);
    } finally {
        if (db) await db.close();
    }
})();
