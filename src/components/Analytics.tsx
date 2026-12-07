// 広告・アクセス計測タグ（管理画面で ID を登録した場合のみ読み込む）。
// ID は形式を厳密に検証し、不正な値は無視する。
export function Analytics({ ga4Id, metaPixelId }: { ga4Id: string | null; metaPixelId: string | null }) {
  const ga = ga4Id && /^G-[A-Z0-9]{4,20}$/.test(ga4Id) ? ga4Id : null;
  const px = metaPixelId && /^\d{6,20}$/.test(metaPixelId) ? metaPixelId : null;
  return (
    <>
      {ga && (
        <>
          <script async src={`https://www.googletagmanager.com/gtag/js?id=${ga}`} />
          <script
            dangerouslySetInnerHTML={{
              __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga}',{anonymize_ip:true});`,
            }}
          />
        </>
      )}
      {px && (
        <script
          dangerouslySetInnerHTML={{
            __html: `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${px}');fbq('track','PageView');`,
          }}
        />
      )}
    </>
  );
}
