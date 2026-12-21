# Food & Drink pilot: database review checklist

The app's opt-in approval checks have browser coverage. These checks don't
establish which rows the hosted database returns or which approval fields an
app session can modify. Do not enable the pilot on that evidence alone.

`scripts/staging-food-drink-review-readiness.sql` is a read-only inventory.
It reports relation presence, row-level security state, restrictive read
policy counts, and effective insert/update grants for moderation fields.
It does not read any post, account, or storage object. A null result denotes
missing schema or role prerequisites, not a pass. A grant is not proof that
a policy permits a write, and a policy count says nothing about the policy's
condition.

Before a separately approved Staging rollout, observe these behaviors with
disposable accounts and synthetic photos only:

- The author can read their own pending post; another signed-in account
  cannot read it. Repeat with an approved and a hidden control.
- Ordinary sessions may create only a pending review request for their own
  post. They cannot assign an approved state or change a moderation decision.
- Reading a photo or creating a signed URL remains subject to separate private
  storage permissions. An approved listing read is not a photo grant.

The inventory has only been exercised against an in-memory test database. It
does not install policies, switch modes, or query a hosted environment.
