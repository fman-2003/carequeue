This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## WhatsApp notifications

Every notification is saved in the app (Notifications page) and, when the person has a phone and has not sent STOP, also sent on WhatsApp through Meta's WhatsApp Cloud API. A button answered in either place closes it in both.

1. Create a Meta app (type "Business") with the WhatsApp product, and a System user token with `whatsapp_business_messaging` and `whatsapp_business_management`.
2. Fill the `WHATSAPP_*` values in `.env.local` (see `.env.example`) and in Vercel.
3. Create the message templates from `lib/notifications/catalog.ts`, and wait for Meta to approve them:
   ```bash
   npm run whatsapp:templates            # check the texts, create missing templates, show their status
   npm run whatsapp:templates -- --check # only check the texts
   ```
4. In Meta: WhatsApp > Configuration, set the callback URL to `https://<your-domain>/api/webhooks/whatsapp` with your `WHATSAPP_VERIFY_TOKEN`, and subscribe to `messages`. For local testing, use a tunnel such as ngrok.
5. Database steps, once:
   ```bash
   npm run db:indexes          # creates the new indexes
   npm run db:phones           # dry run: lists phones still saved as 080...
   npm run db:phones -- --apply # rewrites them as +234...
   ```

Set `NOTIFICATIONS_DISABLED=1` to keep the app items but send nothing on WhatsApp (tests use this).

To add a notification type: add it to the catalog, run `npm run whatsapp:templates`, wait for approval, then call `notifyUser` where the event happens.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
