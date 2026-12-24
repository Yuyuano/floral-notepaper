import type { PluggableList } from "unified";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkCjkFriendly from "remark-cjk-friendly";
import remarkCjkFriendlyGfmStrikethrough from "remark-cjk-friendly-gfm-strikethrough";
import remarkAlerts from "./remarkAlerts";
import remarkImgHtml from "./remarkImgHtml";

function createRemarkPlugins(convertHtml: boolean): PluggableList {
  return [
    [remarkGfm, { singleTilde: false }],
    remarkMath,
    remarkAlerts,
    remarkCjkFriendly,
    [remarkCjkFriendlyGfmStrikethrough, { singleTilde: false }],
    [remarkImgHtml, { convertHtml }],
  ];
}

export const remarkPlugins = createRemarkPlugins(true);
export const remarkPluginsWithHtml = createRemarkPlugins(false);

const sanitizeSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "mark", "center", "font", "u", "abbr"],
  attributes: {
    ...defaultSchema.attributes,
    "*": [
      ...(defaultSchema.attributes?.["*"] ?? []),
      "style",
      "className",
      "data-alert-type",
      "dataAlertType",
    ],
    font: ["color", "size", "face"],
    abbr: ["title"],
  },
  // 默认协议白名单不含 file，不放行的话 HTML 渲染模式下 file:// 链接会被剥掉 href
  protocols: {
    ...defaultSchema.protocols,
    href: [...(defaultSchema.protocols?.href ?? []), "file"],
  },
};

export const htmlPlugins: PluggableList = [rehypeRaw, [rehypeSanitize, sanitizeSchema]];
