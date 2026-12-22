# Blog builder

A drag and drop blog builder that runs on your own computer. Arrange your pages like a magazine, then publish a plain website you can host anywhere.

![The editor: a post on the page, with a toolbar for the font, size and colour of the selected words](docs/editor.png)

- **No account, no cloud, no tracking.** Your posts are files in a folder on your computer. The pages you publish load nothing from other companies unless you add a comment service.
- **Nothing to install except [Node.js](https://nodejs.org) 22 or newer.** There are no packages to download.
- **What you arrange is what readers get.** The editor and the published site are drawn by the same code.

## Start

1. Install [Node.js](https://nodejs.org).
2. Download this repository (**Code**, then **Download ZIP**) and unzip it.
3. On Windows, double-click **Start blog builder**. On a Mac or Linux, run `npm start` in the folder.

It opens in your browser. Keep the small window open while you work.

## Making pages

- Drag blocks from the left onto the page, or drop photos straight in from a folder.
- Drag a block to move it. Drop it on the side of another block to put them next to each other.
- Pull the handles on a block's edges to resize it. It snaps to 12 columns.
- Everything saves by itself. Ctrl+Z undoes, and Alt with the arrow keys moves the selected block.

There are blocks for text, headings, photos, galleries, pull quotes, buttons, lines, spaces and lists of posts.

## Making it yours

![The Design panel, with type sets, colours and page shape](docs/design.png)

| To change | Do this |
| --- | --- |
| A few words | Select them. The bar above the text sets font, size, colour, highlight, bold, italic, underline and links. |
| A whole block, title or caption | Click it and use **Lettering** on the right. It adds weight, capitals, letter spacing and line spacing. |
| Every block of that kind | Style one, then choose **Use for all headings** (or titles, quotes, buttons…). |
| The whole blog | Open **Design** for type sets, headline and reading fonts, colours, page width, spacing and rounded corners. |

There are 37 fonts included, and **Add your own font** takes a `.woff2`, `.woff`, `.ttf` or `.otf` file. Check that its licence allows use on websites. Only the fonts your pages use are published.

Rows can have their own background, photos can have frames, and **Phone** shows how a page looks on a small screen.

## Going online

**Publish** builds the finished website in the `site` folder. Upload that folder to any web host. The builder explains how to do it with Netlify, which has a free plan.

Drafts, and photos used only in drafts, are left out.

For comments, paste the code from a service such as giscus, Disqus or Hyvor Talk under **Design**. Those services load from their own servers, so readers' browsers will contact them.

## Your files

| Folder | What it is |
| --- | --- |
| `content` | Your blog: posts, settings, photos and added fonts. **Back this up.** |
| `content/trash` | Deleted posts. |
| `site` | The finished website. It is rebuilt each time you publish, so don't edit it by hand. |

Git ignores both `content` and `site`, so your blog, including its drafts, stays out of any copy of this repository you push.

Photos are re-saved when you add them, which removes hidden details such as where they were taken. Animated GIFs are kept exactly as they are.

## Security

The builder only answers to your own computer, and turns away requests that come from other websites. It has no password, so don't make it reachable from a network.

## For developers

Plain JavaScript, with no build step and no dependencies.

| Path | What it does |
| --- | --- |
| `server.js` | Local server and file storage |
| `build.js` | Writes the finished website |
| `shared/model.js` | The page model and every layout rule |
| `shared/look.js`, `shared/fonts.js` | Fonts, sizes and colours, turned into CSS |
| `shared/render.js`, `shared/site.css` | Pages, for both the editor and the website |
| `editor/` | The editor |

`npm test` runs the tests. Set `BLOG_DIR` to keep a blog in another folder, and `PORT` to change the port from 4321.

## Licence

The code is under the [MIT licence](LICENSE). The fonts in `shared/fonts` are under the SIL Open Font License, and each one's notice is in [`shared/fonts/licences`](shared/fonts/licences).
