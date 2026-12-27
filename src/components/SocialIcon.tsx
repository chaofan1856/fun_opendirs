"use client";

import {
  DiscordOutlined, GithubOutlined, LinkedinOutlined, LinkOutlined, MailOutlined, PhoneOutlined, RedditOutlined, SendOutlined,
  TikTokOutlined, WechatOutlined, WeiboOutlined, WhatsAppOutlined, XOutlined, YoutubeOutlined,
} from "@ant-design/icons";

const MAP: Record<string, typeof LinkOutlined> = {
  github: GithubOutlined, x: XOutlined, twitter: XOutlined, discord: DiscordOutlined, youtube: YoutubeOutlined, wechat: WechatOutlined,
  weibo: WeiboOutlined, linkedin: LinkedinOutlined, reddit: RedditOutlined, tiktok: TikTokOutlined, douyin: TikTokOutlined,
  telegram: SendOutlined, whatsapp: WhatsAppOutlined, email: MailOutlined, phone: PhoneOutlined,
};

/** Brand/channel icon by name (case-insensitive); unknown names get a generic link icon. */
export default function SocialIcon({ name }: { name: string }) {
  const Icon = MAP[name.toLowerCase().replace(/[^a-z]/g, "")] ?? LinkOutlined;
  return <Icon aria-hidden />;
}
