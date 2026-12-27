import { getDict, ts } from "@/lib/i18n";
import { adContacts, channelDisplay, channelHref, type ChannelType, type ContactSetting } from "@/lib/settings";
import type { Locale } from "@/lib/site";
import SocialIcon from "./SocialIcon";

/** Ad-sales contacts from Admin → 站点设置: Telegram and email first and largest, then other channels, QR code and note. */
export default function ContactCards({ contact, locale }: { contact: ContactSetting; locale: Locale }) {
  const d = getDict(locale);
  const list = adContacts(contact);
  const label: Record<ChannelType, string> = { email: d.chEmail, wechat: d.chWechat, telegram: d.chTelegram, whatsapp: d.chWhatsapp, phone: d.chPhone, link: d.chLink };
  const note = ts(contact.note, locale);
  if (!list.length && !contact.qrUrl) return null;
  return (
    <div className="od-contact">
      <div className="od-channels">
        {list.map((c, i) => {
          const href = channelHref(c);
          const main = c.type === "telegram" || c.type === "email";
          const inner = (
            <>
              <span className={`od-channel-icon od-ch-${c.type}`}><SocialIcon name={c.type} /></span>
              <span style={{ minWidth: 0 }}>
                <small>{c.label || label[c.type]}</small>
                <b dir="ltr">{channelDisplay(c)}</b>
              </span>
            </>
          );
          const cls = `od-channel${main ? " od-channel-main" : ""}`;
          return href ? (
            <a key={i} className={cls} href={href} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener" } : {})}>{inner}</a>
          ) : (
            <div key={i} className={cls}>{inner}</div>
          );
        })}
      </div>
      {contact.qrUrl && (
        <div className="od-qr">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={contact.qrUrl} alt={d.scanQr} />
          {d.scanQr}
        </div>
      )}
      {note && <p className="wm-muted" style={{ margin: "4px 0 0", fontSize: 13.5, width: "100%" }}>{note}</p>}
    </div>
  );
}
