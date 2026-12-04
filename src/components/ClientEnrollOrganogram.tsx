import React from 'react';

export const ClientEnrollOrganogram: React.FC = () => {
  return (
    <section
      id="client-enroll-organogram"
      aria-label="Enrollment Method Guide"
      className="mt-2 rounded-xl border border-slate-200 bg-white/95 px-2.5 py-2.5 sm:px-3.5 sm:py-3 shadow-xs text-slate-900 select-none"
    >
      {/* Top Centered Heading */}
      <h3 className="text-center text-xs sm:text-sm font-extrabold text-[#0d356b] mb-2 tracking-tight">
        নিচের যে কোনও একটি পদ্ধতি অনুসরণ করুন
      </h3>

      <div className="space-y-2">
        {/* পদ্ধতি-১ (দ্রুত) */}
        <div className="rounded-lg bg-amber-50/75 border border-amber-200/90 px-2.5 py-2 text-[11px] sm:text-xs font-medium leading-relaxed text-slate-900">
          <span className="inline-block font-extrabold text-amber-950 bg-amber-200/85 border border-amber-300 rounded-md px-1.5 py-0.5 mr-1.5 text-[10.5px] sm:text-xs align-middle">
            পদ্ধতি-১ (দ্রুত)
          </span>
          <span>(১) প্রতিযোগীর নাম </span>
          <span className="font-bold text-amber-700 mx-0.5">-&gt;</span>
          <span> (২) </span>
          <span className="font-bold text-[#0d356b]">“Skip to events”</span>
          <span> এ ক্লিক করুন </span>
          <span className="font-bold text-amber-700 mx-0.5">-&gt;</span>
          <span> (৩) পছন্দের ইভেন্টগুলি বেছে নিন </span>
          <span className="text-slate-700">
            (প্রথম ইভেন্ট অনুযায়ী প্রার্থীর উচ্চতা ও লিঙ্গ স্বয়ংক্রিয়ভাবে নির্বাচিত হয়ে যাবে।)
          </span>
          <span className="font-bold text-amber-700 mx-0.5"> -&gt; </span>
          <span className="font-bold text-slate-950">“Enroll”</span>
          <span> বাটনে ক্লিক করুন</span>
        </div>

        {/* পদ্ধতি-২ (সাধারণ) */}
        <div className="rounded-lg bg-sky-50/80 border border-sky-200/90 px-2.5 py-2 text-[11px] sm:text-xs font-medium leading-relaxed text-slate-900">
          <span className="inline-block font-extrabold text-sky-950 bg-sky-200/85 border border-sky-300 rounded-md px-1.5 py-0.5 mr-1.5 text-[10.5px] sm:text-xs align-middle">
            পদ্ধতি-২ (সাধারণ)
          </span>
          <span>(১) প্রতিযোগীর নাম </span>
          <span className="font-bold text-sky-700 mx-0.5">-&gt;</span>
          <span> (২) </span>
          <img
            src="/assets/aistudio/rightbtn_a6a82eb3.png"
            alt="Next button"
            className="inline-block w-4 h-4 sm:w-[18px] sm:h-[18px] rounded align-middle mx-0.5 -mt-0.5"
          />
          <span> এ ক্লিক করুন </span>
          <span className="font-bold text-sky-700 mx-0.5">-&gt;</span>
          <span> (৩) প্রার্থীর উচ্চতা মাপ ও লিঙ্গ নির্বাচন করে </span>
          <img
            src="/assets/aistudio/rightbtn_a6a82eb3.png"
            alt="Next button"
            className="inline-block w-4 h-4 sm:w-[18px] sm:h-[18px] rounded align-middle mx-0.5 -mt-0.5"
          />
          <span> এ ক্লিক করুন </span>
          <span className="font-bold text-sky-700 mx-0.5">-&gt;</span>
          <span> (৪) পছন্দের ইভেন্টগুলি বেছে নিন </span>
          <span className="font-bold text-sky-700 mx-0.5">-&gt;</span>{' '}
          <span className="font-bold text-slate-950">“Enroll”</span>
          <span> বাটনে ক্লিক করুন</span>
        </div>
      </div>
    </section>
  );
};
