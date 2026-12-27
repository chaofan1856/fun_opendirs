"use client";

import { SearchOutlined } from "@ant-design/icons";
import { Input } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SearchBox({
  locale,
  placeholder,
  buttonText,
  size = "middle",
  defaultValue = "",
}: {
  locale: string;
  placeholder: string;
  buttonText?: string;
  size?: "large" | "middle";
  defaultValue?: string;
}) {
  const router = useRouter();
  const [v, setV] = useState(defaultValue);
  // Real <form> with GET so search works without JavaScript and matches the SearchAction in JSON-LD.
  return (
    <form
      action={`/${locale}/search`}
      method="get"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const q = v.trim();
        if (q) router.push(`/${locale}/search?q=${encodeURIComponent(q)}`);
      }}
    >
      <Input.Search
        name="q"
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={placeholder}
        enterButton={buttonText ?? <SearchOutlined />}
        size={size}
        allowClear
        aria-label={placeholder}
        onSearch={(q) => q.trim() && router.push(`/${locale}/search?q=${encodeURIComponent(q.trim())}`)}
      />
    </form>
  );
}
