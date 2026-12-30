import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import sql from "mssql";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const username = String(body.username || "").trim();
    const password = String(body.password || "");

    if (!username || !password) {
      return NextResponse.json(
        {
          success: false,
          message: "Username and password are required",
        },
        { status: 400 }
      );
    }

    const pool = await getPool();

    /*
     * IMPORTANT:
     * এখানে আপনার actual operator table name দিতে হবে।
     *
     * এখন আমরা প্রথমে database থেকে table name বের করছি
     * যেখানে OperatorId, Name এবং Pword আছে।
     */

    const tableResult = await pool.request().query(`
      SELECT TOP 1
        TABLE_SCHEMA,
        TABLE_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE COLUMN_NAME = 'OperatorId'
        AND TABLE_NAME IN (
          SELECT TABLE_NAME
          FROM INFORMATION_SCHEMA.COLUMNS
          WHERE COLUMN_NAME = 'Name'
        )
        AND TABLE_NAME IN (
          SELECT TABLE_NAME
          FROM INFORMATION_SCHEMA.COLUMNS
          WHERE COLUMN_NAME = 'Pword'
        )
      ORDER BY TABLE_SCHEMA, TABLE_NAME
    `);

    if (tableResult.recordset.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Operator table was not found in the database.",
        },
        { status: 500 }
      );
    }

    const schema = tableResult.recordset[0].TABLE_SCHEMA;
    const tableName = tableResult.recordset[0].TABLE_NAME;

    console.log(
      `[LOGIN] Using table: ${schema}.${tableName}`
    );

    /*
     * Table/column names cannot be parameters.
     * তাই SQL injection এড়ানোর জন্য bracket ব্যবহার করছি।
     */

    const safeTable = `[${schema.replace(/]/g, "]]")}].[${tableName.replace(/]/g, "]]")}]`;

    const result = await pool
      .request()
      .input("username", sql.VarChar(50), username)
      .input("password", sql.VarChar(50), password)
      .query(`
        SELECT TOP 1
          OperatorId,
          Name,
          Designation,
          AllowPageNo,
          Hint,
          DiscountPercent,
          ActiveDactive,
          MobileNo
        FROM ${safeTable}
        WHERE Name = @username
          AND Pword = @password
      `);

    if (result.recordset.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid username or password",
        },
        { status: 401 }
      );
    }

    const dbUser = result.recordset[0];

    if (Number(dbUser.ActiveDactive) !== 1) {
      return NextResponse.json(
        {
          success: false,
          message: "This user account is inactive.",
        },
        { status: 403 }
      );
    }

    const user = {
      OperatorId: Number(dbUser.OperatorId),
      Name: String(dbUser.Name),
      Designation: Number(dbUser.Designation ?? 0),
      AllowPageNo: String(dbUser.AllowPageNo ?? ""),
      Hint: dbUser.Hint ?? null,
      DiscountPercent: Number(
        dbUser.DiscountPercent ?? 0
      ),
      ActiveDactive: Number(
        dbUser.ActiveDactive ?? 0
      ),
      MobileNo: dbUser.MobileNo ?? null,
    };

    console.log("[LOGIN] User found:", user);

    return NextResponse.json({
      success: true,
      message: "Login successful",
      user,
    });
  } catch (error) {
    console.error("LOGIN API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Database error",
      },
      { status: 500 }
    );
  }
}