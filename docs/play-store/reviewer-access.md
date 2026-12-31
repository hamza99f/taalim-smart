# Google Play — app access for reviewers

Play requires working credentials if any part of the app is behind a login. Taalim Smart's public area
(home, services, FAQ, contact, institution public page) is open; the dashboards are not.

## What to provide in Play Console → App content → App access

Choose **“All or some functionality is restricted”** and add one working account:

```
Type: username/e-mail + password
E-mail: <owner-created reviewer account, e.g. reviewer@your-domain.tld>
Password: <kept ONLY in Play Console — never in this repository>
Instructions (Arabic/French):
  1. Ouvrir l'application → « Connexion ».
  2. Se connecter avec les identifiants ci-dessus (adresse déjà confirmée).
  3. Le tableau de bord de l'établissement « Établissement de démonstration » s'ouvre avec des cours et des demandes de test.
```

## How the owner creates that account (do not commit the password)

1. In Supabase → **Authentication → Users → Add user**, create
   `reviewer@<your-domain>` with a strong password and **Auto Confirm User = ON**.
2. Sign in with it once in the web app, create an institution named *Établissement de démonstration*
   and add 1–2 courses so reviewers see a populated dashboard.
3. Put the credentials **only** in Play Console → App access.
4. Delete or disable the account after the review if you prefer.

> The coding agent cannot create this account: it has no access to the Supabase project, and storing
> any password in the repository would violate the project rules.
