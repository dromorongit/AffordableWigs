import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import Admin from "@/models/Admin";
import { getCurrentAdmin } from "@/lib/auth";
import { cookieAuthOriginGuard } from "@/lib/originCheck";

// Admin seed endpoint.
// - Never allowed in production unless ALLOW_ADMIN_SEED=true is explicitly set.
// - The first admin may be bootstrapped without an existing admin ONLY when
//   ALLOW_ADMIN_SEED=true AND no admin currently exists in the database.
// - Otherwise an authenticated admin (getCurrentAdmin()) is required.
export async function POST(request: NextRequest) {
  const originResponse = cookieAuthOriginGuard(request);
  if (originResponse) return originResponse;

  const allowAdminSeed = process.env.ALLOW_ADMIN_SEED === "true";

  if (process.env.NODE_ENV === "production" && !allowAdminSeed) {
    return NextResponse.json(
      { error: "Admin seed endpoint is disabled in production" },
      { status: 403 }
    );
  }

  try {
    await connectDB();

    const existingAdmin = await Admin.findOne();

    if (!existingAdmin) {
      // Bootstrap: create the first admin. Only allowed with the explicit flag.
      if (!allowAdminSeed) {
        return NextResponse.json(
          { error: "Bootstrapping the first admin requires ALLOW_ADMIN_SEED=true" },
          { status: 403 }
        );
      }

      // Create initial admin - password should be changed in production
      const admin = await Admin.create({
        email: "admin@affordablewigsgh.com",
        password: "ChangeMe123!", // Default password - MUST be changed in production
        name: "Admin",
      });

      return NextResponse.json(
        {
          message: "Admin created successfully",
          admin: { email: admin.email, name: admin.name },
          warning: "Please change the default password immediately!",
        },
        { status: 201 }
      );
    }

    // An admin already exists: require authentication as an admin.
    const admin = await getCurrentAdmin();
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    return NextResponse.json(
      { message: "Admin already exists" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error creating admin:", error);
    return NextResponse.json({ error: "Failed to create admin" }, { status: 500 });
  }
}
