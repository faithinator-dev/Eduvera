const authCookieOptions = (env = process.env) => ({
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000,
});

const clearAuthCookie = (res, env = process.env) => {
  const { maxAge, ...options } = authCookieOptions(env);
  res.clearCookie("ed_token", options);
};

module.exports = { authCookieOptions, clearAuthCookie };
