# MatchMySize

MatchMySize is organized as a modular-monolith system with one Spring Boot backend for the web and mobile clients.

```text
.
├── frontend/       React + Vite website (Netlify)
├── backend/        Spring Boot modular monolith (Render)
├── netlify.toml
└── render.yaml
```

## Architecture

- **Clients:** the website and mobile app communicate only with the Spring API.
- **Authentication:** Spring performs Supabase Auth registration, login, refresh, logout, and password operations. Clients never receive Supabase project credentials.
- **Application API:** Spring modules cover identity, OTP, customer profiles, measurements, family members, seller workspaces, and catalog data.
- **Database:** Supabase PostgreSQL, managed by Flyway migrations and accessed only by Spring.
- **Catalog ownership:** every product/size record has a required PostgreSQL foreign key to its seller account; deleting a seller with catalog data is restricted.
- **Images:** Cloudinary uploads remain unchanged.
- **SMS:** Text.lk is called only by Spring.

Legacy customer accounts were intentionally reset. Seller and super-admin identities and profiles were retained in Supabase, but they require a password reset before their first Supabase login because the previous password hashes are not portable. New customer accounts must be created through the OTP registration API.

## Seller portal

- Existing sellers sign in at `/seller/login` with their linked email or phone number.
- New sellers register at `/seller/register`; phone OTP verification is required before Supabase Auth and the seller profile are created.
- `/seller/dashboard` shows the authenticated seller's business profile and live catalog totals.
- `/seller/categories` creates and edits seller-owned clothing categories and size charts. Each size accepts an optional system such as UK, US, or EU (including custom labels) alongside its size value. Customers see the full label, e.g. UK 10, in recommendations and can view the chart's available sizes in recommendation details. Measurements may be entered in cm or inches and are persisted in cm.
- Product inventory management is intentionally excluded. Seller data is scoped by the authenticated seller ID and flows into the existing customer recommendation catalog.

## Admin Console

Sign in at `/admin/login` with the email and password of an active `admin` or `super_admin` account. The customer and seller directories support profile edits and account suspension or reactivation. Administrators can also manage seller chart visibility, moderate customer website reviews, and review account activity.

The backend applies Flyway migration V13 during deployment. Deploy the backend before publishing the frontend with the new console.

## Local development

1. Start a database for the backend.

   For local Postgres:

```bash
cd backend
docker compose up -d postgres
```

   This exposes PostgreSQL at `jdbc:postgresql://localhost:54322/postgres` with username `postgres` and password `postgres`, matching the backend defaults.

   For Supabase instead, copy `backend/.env.example` to `backend/.env` and fill in the database and Supabase values.

2. Copy `frontend/.env.example` to `frontend/.env` and set the backend URL and Cloudinary values.
3. Start the backend:

```bash
cd backend
./mvnw spring-boot:run
```

4. Start the frontend in another terminal:

```bash
cd frontend
npm install
npm run dev
```

The browser opens at `http://localhost:5173`; the Spring API listens at `http://localhost:8080`.

## Production

- Render reads `render.yaml` and builds `backend/Dockerfile`.
- Netlify reads `netlify.toml`, builds `frontend/`, and applies the SPA fallback.
- Add the values documented in each `.env.example` to the relevant provider dashboard. Never commit real credentials.

### Search engine setup

The public landing page is prepared for indexing. Before the first production deploy, set `VITE_SITE_URL` in Netlify to the final canonical HTTPS URL, for example `https://www.matchmysize.com` (without a trailing slash). The frontend build generates `/robots.txt` and `/sitemap.xml` using that URL.

After deployment, verify the domain in Google Search Console, submit `https://www.your-domain.com/sitemap.xml`, and request indexing for the home page. Account, customer app, authentication, and seller portal routes intentionally send `noindex` headers.
