# Eduvera public website content

## Pages

- `/`: public product landing page.
- `/how-it-works`: product workflow overview.
- `/register-guide`: school registration walkthrough.
- `/pricing`: subscription plans and the live module comparison.
- `/faq`: frequently asked questions.
- `/about`: product overview and principles.
- `/contact`: public enquiry form.
- `/blog`: code-managed article index.
- `/blog/:slug`: article page and reader comments.
- `/privacy` and `/terms`: legal drafts that require professional review.

## Adding a blog post

Blog posts are not created through a dashboard. Edit `content/blogPosts.js`, add an object to the exported array, and deploy the application.

Each post needs a unique URL-safe `slug`, a `title`, `category`, `excerpt`, `author`, ISO `publishedAt` date, `readTime`, and a `paragraphs` array. Keep the slug stable after publishing because it becomes the public article URL.

Example:

```js
{
  slug: "planning-a-better-school-term",
  title: "Planning a better school term",
  category: "School operations",
  excerpt: "A short summary shown on the blog index and in search previews.",
  author: "Eduvera Team",
  publishedAt: "2026-12-20",
  readTime: "3 min read",
  paragraphs: [
    "First article paragraph.",
    "Second article paragraph."
  ]
}
```

Use plain text paragraphs. EJS escapes article text and comments before rendering.

## Reader comments

Comments are stored in MongoDB in the `blogcomments` collection. The form does not ask readers for an email address. The application applies basic rate limiting and a honeypot field. Comments are currently published immediately; there is not yet an owner-facing moderation inbox. An operator can hide a comment directly in MongoDB by setting its `status` to `hidden`.

## Contact enquiries

Contact form submissions are stored in the `contactmessages` collection. There is not yet an owner-facing inbox or email notification, so configure that workflow before advertising the contact form as a monitored support channel.

## Legal pages

The privacy policy and terms are draft content only. Do not remove their draft notices or enable search indexing until the legal entity details, privacy contact, retention schedule, subprocessors, governing law and customer agreement have been reviewed and approved.
