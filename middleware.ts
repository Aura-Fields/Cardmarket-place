import { withAuth } from "next-auth/middleware";

// Gate the /admin section behind an authenticated session.
// Fine-grained ADMIN-role checks additionally happen server-side
// in each /api route (see requireAdmin() in the admin API routes),
// since middleware only has access to the JWT, not a DB lookup.
export default withAuth({
  pages: { signIn: "/" },
});

export const config = {
  matcher: ["/admin/:path*"],
};
