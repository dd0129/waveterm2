import type { Config } from "@docusaurus/types";
import rehypeHighlight from "rehype-highlight";
import { docOgRenderer } from "./src/renderer/image-renderers";

const isEmbedded = !!process.env.EMBEDDED;
const baseUrl = isEmbedded ? "/docsite/" : "/";
const siteUrl = process.env.DOCSITE_URL || "https://example.com/";
const docsEditUrl = !isEmbedded ? process.env.DOCSITE_EDIT_URL : undefined;
const algoliaConfig =
    !isEmbedded &&
    process.env.DOCSEARCH_APP_ID &&
    process.env.DOCSEARCH_API_KEY &&
    process.env.DOCSEARCH_INDEX_NAME
        ? {
              appId: process.env.DOCSEARCH_APP_ID,
              apiKey: process.env.DOCSEARCH_API_KEY,
              indexName: process.env.DOCSEARCH_INDEX_NAME,
          }
        : undefined;
const plausibleDomain = !isEmbedded ? process.env.PLAUSIBLE_DOMAIN : undefined;
const externalNavbarItems = !isEmbedded
    ? [
          process.env.DOCSITE_STORYBOOK_URL && {
              position: "left",
              href: process.env.DOCSITE_STORYBOOK_URL,
              label: "Storybook",
          },
          process.env.DOCSITE_DISCORD_URL && {
              href: process.env.DOCSITE_DISCORD_URL,
              position: "right",
              className: "header-link-custom custom-icon-discord",
              "aria-label": "Discord invite",
          },
          process.env.DOCSITE_GITHUB_URL && {
              href: process.env.DOCSITE_GITHUB_URL,
              position: "right",
              className: "header-link-custom custom-icon-github",
              "aria-label": "GitHub repository",
          },
      ].filter(Boolean)
    : [];

const config: Config = {
    title: "Wave Terminal Documentation",
    tagline: "Level Up Your Terminal With Graphical Widgets",
    favicon: "img/logo/wave-logo_appicon.svg",

    // Set the production url of your site here
    url: siteUrl,
    // Set the /<baseUrl>/ pathname under which your site is served
    // For GitHub pages deployment, it is often '/<projectName>/'
    baseUrl,

    // GitHub pages deployment config.
    // If you aren't using GitHub pages, you don't need these.
    organizationName: process.env.DOCSITE_GITHUB_ORG || "example", // Usually your GitHub org/user name.
    projectName: process.env.DOCSITE_GITHUB_PROJECT || "waveterm-docs", // Usually your repo name.
    deploymentBranch: "main",

    onBrokenAnchors: "ignore",
    onBrokenLinks: "throw",
    onBrokenMarkdownLinks: "warn",
    trailingSlash: false,

    // Even if you don't use internationalization, you can use this field to set
    // useful metadata like html lang. For example, if your site is Chinese, you
    // may want to replace "en" with "zh-Hans".
    i18n: {
        defaultLocale: "en",
        locales: ["en"],
    },
    plugins: [
        [
            "content-docs",
            {
                path: "docs",
                routeBasePath: "/",
                exclude: ["features/**"],
                editUrl: docsEditUrl,
                rehypePlugins: [rehypeHighlight],
            } as import("@docusaurus/plugin-content-docs").Options,
        ],
        "ideal-image",
        [
            "@docusaurus/plugin-sitemap",
            {
                changefreq: "daily",
                filename: "sitemap.xml",
            },
        ],
        !isEmbedded && [
            "@waveterm/docusaurus-og",
            {
                path: "./preview-images", // relative to the build directory
                imageRenderers: {
                    "docusaurus-plugin-content-docs": docOgRenderer,
                },
            },
        ],
        "docusaurus-plugin-sass",
        "@docusaurus/plugin-svgr",
    ].filter((v) => v),
    themes: [
        ["classic", { customCss: "src/css/custom.scss" }],
        algoliaConfig && "@docusaurus/theme-search-algolia",
    ].filter((v) => v),
    themeConfig: {
        docs: {
            sidebar: {
                hideable: false,
                autoCollapseCategories: false,
            },
        },
        colorMode: {
            defaultMode: "light",
            disableSwitch: false,
            respectPrefersColorScheme: true,
        },
        navbar: {
            logo: {
                src: "img/logo/wave-light.png",
                srcDark: "img/logo/wave-dark.png",
                href: process.env.DOCSITE_HOME_URL || "/",
            },
            hideOnScroll: true,
            items: [
                {
                    type: "doc",
                    position: "left",
                    docId: "index",
                    label: "Docs",
                },
                ...externalNavbarItems,
            ].flat(),
        },
        metadata: [
            {
                name: "keywords",
                content:
                    "terminal, developer, development, command, line, wave, linux, macos, windows, connection, ssh, cli, waveterm, documentation, docs, ai, graphical, widgets, remote, open, source, open-source, go, golang, react, typescript, javascript",
            },
            {
                name: "og:type",
                content: "website",
            },
            {
                name: "og:site_name",
                content: "Wave Terminal Documentation",
            },
            {
                name: "application-name",
                content: "Wave Terminal Documentation",
            },
            {
                name: "apple-mobile-web-app-title",
                content: "Wave Terminal Documentation",
            },
        ],
        footer: {
            copyright: `Copyright © ${new Date().getFullYear()} Command Line Inc. Built with Docusaurus.`,
        },
        ...(algoliaConfig ? { algolia: algoliaConfig } : {}),
    },
    headTags: [
        {
            tagName: "link",
            attributes: {
                rel: "preload",
                as: "font",
                type: "font/woff2",
                "data-next-font": "size-adjust",
                href: `${baseUrl}fontawesome/webfonts/fa-sharp-regular-400.woff2`,
            },
        },
        {
            tagName: "link",
            attributes: {
                rel: "preload",
                as: "font",
                type: "font/woff2",
                "data-next-font": "size-adjust",
                href: `${baseUrl}fontawesome/webfonts/fa-sharp-solid-900.woff2`,
            },
        },
        {
            tagName: "link",
            attributes: {
                rel: "sitemap",
                type: "application/xml",
                title: "Sitemap",
                href: `${baseUrl}sitemap.xml`,
            },
        },
        plausibleDomain && {
            tagName: "script",
            attributes: {
                defer: "true",
                "data-domain": plausibleDomain,
                src: "https://plausible.io/js/script.file-downloads.outbound-links.tagged-events.js",
            },
        },
    ].filter((v) => v),
    stylesheets: [
        `${baseUrl}fontawesome/css/fontawesome.min.css`,
        `${baseUrl}fontawesome/css/sharp-regular.min.css`,
        `${baseUrl}fontawesome/css/sharp-solid.min.css`,
    ],
    staticDirectories: ["static", "storybook"],
};

export default config;
