"use client";

import React, { useState } from "react";

//icons
import { FiCreditCard, FiMail, FiCopy, FiCheck, FiRepeat } from "react-icons/fi";

// Custom Components
import { Button } from "@/components/Button";
import { Tabs } from "@/components/Tabs";
import { useProfile } from "@/context/ProfileContext";
import { useToast } from "@/context/ToastContext";
import { copyToClipboard } from "@/libs/utils";
import {
  buildSignatureHtml,
  getSignatureFields,
  sanitizeSignatureUrl,
  DEFAULT_SIGNATURE_AVATAR,
} from "@/libs/signature-html";

const TOOL_TABS = [
  {
    id: "card",
    label: "Digital Business Card",
    icon: FiCreditCard,
  },
  {
    id: "signature",
    label: "Email Signature Builder",
    icon: FiMail,
  },
];

export default function ToolsPage() {
  const { profile } = useProfile();
  const { success } = useToast();

  const [activeTool, setActiveTool] = useState("card");
  const [cardFlipped, setCardFlipped] = useState(false);
  const [sigCopied, setSigCopied] = useState(false);

  const profileUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/@${profile?.username || "ritesh"}`
      : `https://oneme.app/@${profile?.username || "ritesh"}`;

  const signatureFields = getSignatureFields(profile, profileUrl);
  const safeAvatarUrl = sanitizeSignatureUrl(profile?.avatar, DEFAULT_SIGNATURE_AVATAR);

  // Build Email Signature HTML strictly for clipboard export
  const generateSignatureHtml = () => buildSignatureHtml(profile, profileUrl);

  const handleCopySignature = () => {
    const html = generateSignatureHtml();

    copyToClipboard(html);
    setSigCopied(true);

    success("HTML Email signature copied to clipboard! Paste directly into Gmail/Outlook.");

    setTimeout(() => setSigCopied(false), 2000);
  };

  return (
    <div
      className="
        space-y-8
      "
    >
      {/* Header */}
      <div
        className="
          flex
          flex-col
          justify-between
          gap-4
          sm:flex-row
          sm:items-center
        "
      >
        <div>
          <h1
            className="
              text-2xl
              font-black
              tracking-tight
              text-primary
              sm:text-3xl
            "
          >
            Digital Identity Tools
          </h1>

          <p
            className="
              text-xs
              text-secondary
              sm:text-sm
            "
          >
            Generate shareable business cards and copyable HTML email signatures.
          </p>
        </div>

        <Tabs
          tabs={TOOL_TABS}
          activeTab={activeTool}
          onChange={setActiveTool}
        />
      </div>

      {/* Tool: Digital Business Card */}
      {activeTool === "card" && (
        <div
          className="
            grid
            grid-cols-1
            items-center
            gap-8
            lg:grid-cols-12
          "
        >
          {/* Card Preview Stage */}
          <div
            className="
              flex
              flex-col
              items-center
              justify-center
              space-y-6
              rounded-3xl
              border
              border-subtle
              bg-glass
              p-8
              shadow-2xl
              backdrop-blur-xl
              sm:p-12
              lg:col-span-7
            "
          >
            <div
              onClick={() => setCardFlipped(!cardFlipped)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setCardFlipped(!cardFlipped);
                }
              }}
              aria-label="Flip digital business card"
              className="
                group
                relative
                aspect-[1.75/1]
                w-full
                max-w-md
                cursor-pointer
                select-none
                overflow-hidden
                rounded-3xl
                border
                border-light
                p-6
                shadow-[0_20px_50px_rgba(0,0,0,0.8)]
                transition-all
                duration-500
                sm:p-8
              "
              style={{
                background: "linear-gradient(135deg, #18181b 0%, #09090b 100%)",
              }}
            >
              {/* Subtle NFC / Metallic Chip Graphic */}
              <div
                className="
                  absolute
                  right-6
                  top-6
                  flex
                  items-center
                  gap-2
                "
              >
                <span
                  className="
                    font-mono
                    text-[10px]
                    font-bold
                    text-muted
                  "
                >
                  ONE ME NFC
                </span>

                <div
                  className="
                    flex
                    h-5
                    w-6
                    items-center
                    justify-center
                    rounded
                    border
                    border-light
                    bg-warning-soft
                  "
                >
                  <div
                    className="
                      h-2
                      w-3
                      border-b
                      border-t
                      border-light
                    "
                  />
                </div>
              </div>

              {!cardFlipped ? (
                /* Card Front */
                <div
                  className="
                    flex
                    h-full
                    flex-col
                    justify-between
                  "
                >
                  <div
                    className="
                      flex
                      items-center
                      gap-4
                    "
                  >
                    <img
                      src={safeAvatarUrl}
                      alt={profile?.name || "Profile avatar"}
                      className="
                        h-14
                        w-14
                        rounded-full
                        border-2
                        border-accent/40
                        object-cover
                      "
                    />

                    <div>
                      <h3
                        className="
                          text-lg
                          font-bold
                          tracking-tight
                          text-primary
                        "
                      >
                        {profile?.name || "Your Name"}
                      </h3>

                      <p
                        className="
                          text-xs
                          font-medium
                          text-accent
                        "
                      >
                        {profile?.title || "Your Professional Title"}
                      </p>
                    </div>
                  </div>

                  <div
                    className="
                      space-y-1
                    "
                  >
                    <div
                      className="
                        font-mono
                        text-xs
                        text-secondary
                      "
                    >
                      @{profile?.username || "username"}
                    </div>

                    <div
                      className="
                        flex
                        items-center
                        justify-between
                        font-mono
                        text-[11px]
                        text-muted
                      "
                    >
                      <span>{profile?.email || "your@email.com"}</span>

                      <span
                        className="
                          text-accent
                        "
                      >
                        Tap to flip →
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                /* Card Back */
                <div
                  className="
                    flex
                    h-full
                    items-center
                    justify-between
                    gap-4
                  "
                >
                  <div
                    className="
                      max-w-[60%]
                      space-y-2
                    "
                  >
                    <div
                      className="
                        text-xs
                        font-bold
                        text-primary
                      "
                    >
                      Scan to Connect
                    </div>

                    <p
                      className="
                        text-[11px]
                        leading-snug
                        text-secondary
                      "
                    >
                      Tap NFC or scan QR code to view live OneMe profile and download contact card.
                    </p>

                    <div
                      className="
                        pt-1
                        font-mono
                        text-[10px]
                        text-accent
                      "
                    >
                      oneme.app/@{profile?.username || "username"}
                    </div>
                  </div>

                  <div
                    className="
                      shrink-0
                      rounded-xl
                      bg-white
                      p-2
                      shadow-lg
                    "
                  >
                    <div
                      className="
                        flex
                        h-20
                        w-20
                        items-center
                        justify-center
                        rounded
                        bg-surface-dark
                        font-mono
                        text-[10px]
                        text-primary
                      "
                    >
                      QR Code
                    </div>
                  </div>
                </div>
              )}
            </div>

            <p
              className="
                flex
                items-center
                gap-1.5
                font-mono
                text-xs
                text-secondary
              "
            >
              <FiRepeat
                className="
                  h-3.5
                  w-3.5
                  text-accent
                "
              />

              <span>Click card to preview front/back view</span>
            </p>
          </div>

          {/* Card Info & Download */}
          <div
            className="
              space-y-6
              rounded-3xl
              border
              border-subtle
              bg-glass
              p-6
              backdrop-blur-xl
              sm:p-8
              lg:col-span-5
            "
          >
            <h3
              className="
                text-base
                font-bold
                text-primary
              "
            >
              Digital Business Card
            </h3>

            <p
              className="
                text-xs
                leading-relaxed
                text-secondary
              "
            >
              Your digital business card represents your professional brand at in-person
              conferences, coffee chats, and client meetings.
            </p>

            <div
              className="
                space-y-2
              "
            >
              <Button
                onClick={() => setCardFlipped(!cardFlipped)}
                variant="outline"
                size="md"
                className="
                  w-full
                  justify-center
                "
                icon={FiRepeat}
              >
                Flip Digital Card
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Tool: Email Signature Builder */}
      {activeTool === "signature" && (
        <div
          className="
            grid
            grid-cols-1
            items-start
            gap-8
            lg:grid-cols-12
          "
        >
          {/* Live Signature Stage */}
          <div
            className="
              space-y-6
              rounded-3xl
              border
              border-subtle
              bg-glass
              p-6
              shadow-2xl
              backdrop-blur-xl
              sm:p-8
              lg:col-span-7
            "
          >
            <h3
              className="
                border-b
                border-subtle
                pb-3
                text-sm
                font-bold
                text-primary
              "
            >
              Live Signature Preview
            </h3>

            {/* Email Client Preview Mock */}
            <div
              className="
                space-y-4
                rounded-2xl
                border
                border-light
                bg-white
                p-6
                text-surface-dark
                shadow-xl
              "
            >
              <div
                className="
                  border-b
                  border-subtle
                  pb-2
                  font-mono
                  text-xs
                  text-secondary
                "
              >
                To: client@company.com • Subject: Project Follow-up
              </div>

              <div className="select-all">
                <table
                  cellPadding={0}
                  cellSpacing={0}
                  border={0}
                  style={{
                    fontFamily: "Arial, sans-serif",
                    fontSize: "13px",
                    color: "#333333",
                    lineHeight: 1.4,
                  }}
                >
                  <tbody>
                    <tr>
                      <td style={{ paddingRight: "16px", verticalAlign: "top" }}>
                        <img
                          src={signatureFields.avatar}
                          alt={signatureFields.name}
                          width={70}
                          height={70}
                          style={{
                            borderRadius: "50%",
                            display: "block",
                            objectFit: "cover",
                          }}
                        />
                      </td>
                      <td style={{ borderLeft: "2px solid #6366f1", paddingLeft: "16px", verticalAlign: "top" }}>
                        <div style={{ fontSize: "16px", fontWeight: "bold", color: "#111827" }}>
                          {signatureFields.name}
                        </div>
                        <div style={{ fontSize: "13px", color: "#6366f1", fontWeight: 600, marginTop: "2px" }}>
                          {signatureFields.title}
                        </div>
                        <div style={{ fontSize: "12px", color: "#6b7280", marginTop: "4px" }}>
                          📍 {signatureFields.location}
                        </div>
                        <div style={{ marginTop: "8px", fontSize: "12px" }}>
                          <span style={{ color: "#4b5563" }}>
                            ✉️ {signatureFields.email}
                          </span>
                          {"\u00A0|\u00A0"}
                          <span style={{ color: "#4b5563" }}>
                            📞 {signatureFields.phone}
                          </span>
                        </div>
                        {signatureFields.pageUrl && (
                          <div style={{ marginTop: "6px", fontSize: "12px" }}>
                            <a
                              href={signatureFields.pageUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ color: "#6366f1", textDecoration: "none", fontWeight: "bold" }}
                            >
                              ⚡ OneMe: {signatureFields.pageUrl}
                            </a>
                          </div>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <Button
              onClick={handleCopySignature}
              variant="glow"
              size="lg"
              className="
                w-full
                justify-center
              "
              icon={sigCopied ? FiCheck : FiCopy}
            >
              {sigCopied ? "HTML Signature Copied!" : "Copy HTML Signature"}
            </Button>
          </div>

          {/* Signature Instructions */}
          <div
            className="
              space-y-5
              rounded-3xl
              border
              border-subtle
              bg-glass
              p-6
              backdrop-blur-xl
              sm:p-8
              lg:col-span-5
            "
          >
            <h3
              className="
                text-base
                font-bold
                text-primary
              "
            >
              How to Install
            </h3>

            <ol
              className="
                list-inside
                list-decimal
                space-y-3
                text-xs
                leading-relaxed
                text-secondary
              "
            >
              <li>
                Click <strong>Copy HTML Signature</strong> button.
              </li>

              <li>Open your email client settings (Gmail, Outlook, Apple Mail).</li>

              <li>
                Navigate to the <strong>Signatures</strong> section.
              </li>

              <li>Paste (Ctrl+V / Cmd+V) directly into the signature composer.</li>

              <li>Save changes. Your emails now feature your verified OneMe identity!</li>
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
