# SpaceScout MVP (Netlify static build)

A working front-end prototype of SpaceScout: homepage, search and filters, listing pages with
booking flow, customer bookings, owner registration and listing submission, and an admin dashboard
with listing approval, manual payment confirmation and commission setting.

## Files

- `index.html` – page shell, header, footer
- `styles.css` – brand palette (navy #172B4D, mint #35B89A, cloud #F5F7F8, gold #F2B84B), Manrope and Inter
- `data.js` – categories, sample listings (demonstration data) and configuration
- `app.js` – hash-based router and all views
- `netlify.toml` – Netlify build settings

## Deploy to Netlify

1. Put these files in a folder, or in a GitHub repository.
2. In Netlify: **Add new site → Import an existing project** (or **Deploy manually** and drag the folder in).
3. Build command: leave empty. Publish directory: `.`
4. Deploy. Your site is live at a `*.netlify.app` address.

## Important limits of this version

- **Data is stored in each browser's localStorage.** Owner accounts, bookings and listings are not shared between users or devices. This is for demonstration and user testing.
- **Authentication is not secure.** The admin password is `demo-admin` and is visible in the code.
- **No payments are taken.** Admins confirm payment manually, and a booking shows "paid" only after that confirmation.
- **Commission is calculated in the browser.** Default is 10%, and the admin dashboard changes it. For production, calculate it on the server.
- **Double-booking protection is local only.** A real build needs database constraints (for example a PostgreSQL exclusion constraint on confirmed time ranges per space).

## Going to production (recommended next steps)

1. Create a Supabase project. Add tables for users, owners, spaces, bookings, payments, commissions and payouts, with Row Level Security.
2. Move booking confirmation and commission calculation to Supabase Edge Functions or a Next.js backend, inside database transactions.
3. Replace local auth with Supabase Auth, with role checks (customer, owner, admin).
4. Add Google Maps for map discovery and Resend for email notifications.
5. Integrate Mobile Money (MTN MoMo, Airtel Money) only after the provider agreement and credentials are in place.
6. Store all secrets in Netlify environment variables. Never put them in the front-end code.

## Local preview

Open `index.html` in a browser, or run `npx serve .` in this folder.

## Fonts

- Headings use **Gloock**, the primary brand font. It is a licensed font, so its files are not included. Place your licensed `.woff2` files in a `fonts/` folder, then add the following to the top of `styles.css`:

```css
@font-face { font-family: 'Gloock'; src: url('fonts/Gloock-Regular.woff2') format('woff2'); font-weight: 400; font-display: swap; }
@font-face { font-family: 'Gloock'; src: url('fonts/Gloock-Medium.woff2') format('woff2'); font-weight: 500; font-display: swap; }
```

- Until those files exist, headings fall back to Georgia.
- Body text uses **Manrope** from Google Fonts.
- The logo is a text wordmark with a gold star. Replace it with your official logo file when you have one.

## Live backend (Supabase)

The app now reads and writes a Supabase project. Set the values in `config.js` (the publishable key is safe to expose in the browser; never put the secret or service-role key in this folder).

What is live:
- Public browsing: approved spaces and categories load from the database.
- Accounts: customers and space owners create an account (email and password). An account is required to book.
- Booking: `request_booking` calculates the price and the 10% commission on the server, holds the slot, and blocks overlapping bookings.
- My bookings: customers see their own bookings after signing in.

Owners and admins (signed in with the right role):
- Owners create listings, which the database holds as "pending review". They accept or decline booking requests and see the customer's name and phone for those bookings.
- Admins approve or reject listings, verify owners, see all bookings, confirm payments, and set the commission. Every change is checked by the database.

Still browser-only: the commission used for the price shown on a space page reads the default 10% until the page reloads from the database. Customer email is not shown to owners.

Setup steps:
1. In Supabase, Authentication > Sign In / Providers, decide whether email confirmation is required. If it is on, new accounts must confirm their email before they can sign in.
2. Make an administrator: sign up in the app, then run `update profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');` in the SQL editor.
3. Apply the migrations in `supabase/migrations` in order.
