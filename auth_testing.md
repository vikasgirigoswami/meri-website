# Nestro Auth Testing Notes

- Cookies are httpOnly. Use `-c cookies.txt` (save) and `-b cookies.txt` (send) in curl.
- All `/api/auth/*` endpoints accept JSON.
- Admin seeded on startup from `ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars.
- Bcrypt hash should start with `$2b$`.
- Indexes: `users.email` (unique), `password_reset_tokens.expires_at` (TTL), `login_attempts.identifier`.

## Curl
```
curl -c c.txt -X POST $URL/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@nestro.com","password":"Admin@Nestro123"}'
curl -b c.txt $URL/api/auth/me
```

## Reset attempts (if locked out)
```
mongosh nestro_db --eval 'db.login_attempts.deleteMany({})'
```
