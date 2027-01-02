# Mission — Expanse Tracker

## Core Objective

Expanse Tracker is a personal and family finance dashboard that helps people in Bangladesh log daily expenses, understand monthly spending patterns, and stay on top of recurring bills — all from a single, clean interface.

## Target Audience

- **Primary:** Individual earners in Bangladesh (18–45) who want a simple way to track day-to-day spending without the overhead of a full accounting tool.
- **Secondary:** Small families who share a household budget and want visibility into combined spending across categories.
- **SaaS buyers:** Power users who need unlimited history, priority reports, and multi-device access via a paid subscription.

## Problem It Solves

Most people in Bangladesh have no structured way to record expenses. They either keep mental notes (forgotten in days) or use generic spreadsheets (too tedious to maintain). Expanse Tracker removes friction:

- **One tap to log** an expense from any device.
- **Automatic monthly summaries** so users always know where their money went.
- **Category breakdowns** that make patterns visible at a glance.
- **Recurring vs. one-time distinction** so fixed costs (rent, subscriptions) are separated from variable spending (groceries, outings).

## Currency

Expenses, income and payments are in **Bangladeshi Taka (BDT, ৳)**. Plan prices are also shown in US dollars, but are paid in taka.

## Business Model

- **Free:** unlimited expenses.
- **Monthly, $2.99:** adds income and family sharing.
- **Yearly, $24.99:** the same as Monthly, about 30% cheaper.

Subscription state is managed in the `users` table (`subscriptionPlan`, `subscriptionExpiry`) and controlled by admins via the CMS or by users via the `/pricing` page.
