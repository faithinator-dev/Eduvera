# Eduvera multi-tenant school portals

## What this branch adds

- Each school can use a subdomain such as `kkbc.eduvera.com`.
- The application resolves a school from the request hostname.
- School login queries are scoped to the resolved school.
- A user session is checked against the school resolved from the current hostname.
- The school root page can render a school homepage or redirect to its login page.
- School roles include proprietor/board Super Admin, principal/headmaster Admin, teacher, sub-teacher, bursar, librarian, student and parent.
- New school registrations create the first account as `school_super_admin`.
- Existing student and parent portal routes remain available behind the new portal entry URLs.

## School hostnames

Set the production environment variable:

```env
APP_BASE_DOMAIN=eduvera.com
```

The app accepts the central domain and one school label below it. School hostnames can be resolved from `School.subdomain`; older school records without that field use their existing `School.slug` as a fallback.

Local development supports hostnames such as `kkbc.localhost:3000`. Use a browser or local proxy that can resolve `*.localhost` to your local app.

## DNS and hosting checklist

This code does not configure DNS or hosting automatically. Before production:

1. Add the root domain `eduvera.com` to the hosting project.
2. Add the wildcard domain `*.eduvera.com` to the same project.
3. Create the DNS records required by the host for the root and wildcard domains.
4. Ensure the host provisions a valid TLS certificate for school subdomains.
5. Set `APP_BASE_DOMAIN=eduvera.com` in the production environment.
6. Deploy this branch and test at least two different school subdomains.

Do not enable wildcard routing until the host confirms the wildcard domain and certificate are ready.

## Portal routes

| URL | Allowed roles |
| --- | --- |
| `/admin` | School Super Admin, School Admin |
| `/staff` | Teacher, Sub-teacher, Bursar, Librarian and legacy Staff |
| `/student-portal` | Student |
| `/parent-portal` | Parent |

The new portal routes forward to existing application workspaces. Student and parent dashboards continue to use `/student/dashboard` and `/parent/dashboard`. Teacher workspace continues to use `/teacher/dashboard`.

Bursars are granted access to the existing finance area only. Librarians are granted access to the existing library area only. Sub-teachers currently see their active class/subject assignments in a restricted workspace; additional sub-teacher workflows still need to be built.

## School homepage settings

Each school has:

- `portalSettings.homepageMode = "website"`: render the school homepage at `/`.
- `portalSettings.homepageMode = "portal-only"`: skip the public homepage and redirect `/` to `/student-portal`, which sends unauthenticated visitors to the student login.

The registration form allows a school to choose the subdomain and homepage mode. An authorised School Super Admin can later change the subdomain and update homepage mode, welcome title and message under School Settings. A previous generated school slug remains a hostname fallback for older records. The school homepage links to role-specific login choices.

## Role management

The first account registered for a new school becomes `school_super_admin`. A School Super Admin can manage roles at `/admin/roles`.

The School Super Admin is the proprietor/owner/board role. The School Admin role represents the principal/headmaster and school management. A School Super Admin can use routes that require the School Admin role, but a School Admin cannot access the Super Admin role-management screen. Role changes are recorded in the role-management audit history, and an owner cannot remove their own Super Admin role.

Student and parent role changes are blocked in the generic role manager because those roles are connected to student profiles and parent-student relationships. Manage those accounts through their school records.

### Existing schools

Existing schools may still have the proprietor account stored as `school_admin`. Verify the correct owner first, then run the supplied one-time promotion script from PowerShell:

```powershell
$env:SCHOOL_ID = "YOUR_MONGODB_SCHOOL_OBJECT_ID"
$env:OWNER_USER_ID = "YOUR_VERIFIED_OWNER_USER_OBJECT_ID"
node scripts/promote-school-owner.js
Remove-Item Env:SCHOOL_ID
Remove-Item Env:OWNER_USER_ID
```

The script refuses to promote an account unless it belongs to the selected school and is currently a `school_admin`. Do not promote a principal or another staff member unless the school has confirmed that they are an authorised proprietor/board account.

## Session and tenant security

Authentication cookies intentionally remain host-only. Signing in on `kkbc.eduvera.com` does not create a session for another school's subdomain. Protected requests check that the user account belongs to the school resolved from the current hostname.

Never rely on the subdomain alone for security. Every protected database query must continue to include the relevant school identifier, and new endpoints must follow the same pattern.

## Important items before production

- Configure root and wildcard DNS and TLS at the hosting provider.
- Review every existing route, upload, file stream, export, webhook and background job for school scoping.
- Add owner-approved role changes to the school audit trail.
- Expand the sub-teacher workspace to support its intended teaching duties.
- Review specialist role permissions against the school's actual finance and library policies.
- Test login and cross-school denial with at least two real test schools.
- Verify production redirects and host-only cookies behind the configured reverse proxy.

This branch is an application-code implementation; it does not by itself make the DNS, SSL, hosting configuration or production database migration live.
