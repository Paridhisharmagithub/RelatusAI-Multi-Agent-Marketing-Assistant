'use client';


import React, { useState } from 'react';
import { Sparkles, Zap, Layers, Layout, Upload, Download, Menu, X, ArrowRight } from 'lucide-react';
import { useEffect } from 'react';
import { Player } from "@lottiefiles/react-lottie-player";
import Link from 'next/link';



export default function CampaignAI() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const steps = [
    { title: 'Upload Your Marketing Brief', desc: 'Tell the AI your product, audience, and goal — it takes care of the rest.', icon: <Upload />, color: 'bg-blue-400' },
    { title: 'AI Generates Your Campaign', desc: 'Strategy, visuals, copy, influencer outreach, and posting plan — all crafted intelligently.', icon: <Sparkles />, color: 'bg-rose-400' },
    { title: 'Review & Customize', desc: 'Interactive dashboard lets you tweak images, captions, and schedules — the AI adapts instantly.', icon: <Layout />, color: 'bg-amber-400' },
  ];

  const leftFeatures = [
    {
      icon: <Sparkles className="w-10 h-10" />,
      title: 'Smart Strategy Generation',
      desc: 'AI understands your brief and creates a complete campaign concept tailored for your target audience.',
      color: 'from-blue-100 to-blue-200',
      borderColor: '#C5DFFF' // blue
    },
    {
      icon: <Zap className="w-10 h-10" />,
      title: 'Multi-Step Campaign Automation',
      desc: 'Copywriting, visual creation, influencer research, and media planning — everything happens automatically.',
      color: 'from-amber-100 to-amber-200',
      borderColor: '#FEE999' // amber
    }
  ];

  const rightFeatures = [
    {
      icon: <Layers className="w-10 h-10" />,
      title: 'AI Moodboard That Evolves',
      desc: 'Drag, drop, and tweak images, colors, and notes — watch AI generate visuals and copy aligned to your brand vibe.',
      color: 'from-rose-100 to-rose-200',
      borderColor: '#FFDEE1' // rose
    },
    {
      icon: <Layout className="w-10 h-10" />,
      title: 'Interactive Campaign Canvas',
      desc: 'Review, edit, regenerate, and export your campaign in one intuitive dashboard.',
      color: 'from-teal-100 to-teal-200',
      borderColor: '#C2FBEF' // teal
    }
  ];

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 50); // 50px se zyada scroll ho to navbar change
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div className="min-h-screen bg-white">
      {/* Navigation */}
      <nav
      className={`fixed top-0 w-full z-50 transition-colors duration-500 ${
        scrolled
          ? 'bg-[#FFFAE3] backdrop-blur-md shadow-sm'
          : 'bg-[linear-gradient(135deg,_#FFF9E0,_#FFFFFF)]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
        <div className="text-2xl font-bold text-gray-800">Relatus.AI</div>

        <div className="hidden md:flex items-center gap-8">
          <Link
            href="/chatbot"
            className="block text-[#76BDC3] transition-colors duration-300 font-medium"
          >
            Chatbot
          </Link>
          <Link
            href="/profile_analysis"
            className="block text-[#76BDC3] transition-colors duration-300 font-medium"
          >
            Dashboard
          </Link>
          
          <Link href="/login">
            <button className="px-4 py-1 bg-amber-400 text-gray-900 rounded-full font-semibold hover:bg-amber-500 transition-all flex items-center gap-2 text-md">
              Login
              <ArrowRight className="w-5 h-5" />
            </button>
          </Link>
        </div>

        <button className="md:hidden" onClick={() => setIsMenuOpen(!isMenuOpen)}>
          {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {isMenuOpen && (
        <div className="md:hidden bg-white border-t">
          <div className="px-6 py-4 space-y-4">
            <a href="#about" className="block text-gray-600 hover:text-[#76BDC3] font-medium">About</a>
            <a href="#features" className="block text-gray-600">Features</a>
            <a href="#mission" className="block text-gray-600">Mission</a>
            <a href="#team" className="block text-gray-600">Team</a>
          </div>
        </div>
      )}
    </nav>

      {/* Hero Section */}
      <section id="about" className="pt-32 pb-20 px-6 relative z-0
    bg-[linear-gradient(135deg,_#FFF9E0,_#FFFFFF)]">
        <div className="max-w-7xl mx-auto">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            <div>
              <h1 className="text-6xl md:text-6xl font-bold mb-6 text-[#76BDC3] leading-tight">
                About Relatus.AI with AI and Productivity
              </h1>
              <p className="text-xl text-gray-600 mb-8 leading-relaxed">
                Wherever you are should not be a factor in what you do. Brilliant well-being and productivity at one time will change the way the world works.
              </p>
              <Link href="/chatbot">
      <button className="px-8 py-4 bg-amber-400 text-gray-900 rounded-full font-semibold hover:bg-amber-500 transition-all flex items-center gap-2 text-xl">
        Get Started
        <ArrowRight className="w-5 h-5" />
      </button>
    </Link>
            </div>

            <div className="relative">
              <div className="grid grid-cols-2 gap-4 max-w-3xl mx-auto">
                <div className="space-y-4">
                  {/* Box 1 */}
                  <div className="rounded-2xl shadow-lg border-2 border-gray-100 overflow-hidden">
                    <img
                      src="/book_day.png"
                      alt="Box 1"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Box 2 */}
                  <div className="rounded-2xl shadow-lg overflow-hidden">
                    <img
                      src="/handmade.png"
                      alt="Box 2"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                <div className="space-y-4 pt-8">
                  {/* Box 3 */}
                  <div className="rounded-2xl shadow-lg overflow-hidden">
                    <img
                      src="/coffee.png"
                      alt="Box 3"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Box 4 */}
                  <div className="rounded-2xl shadow-lg border-2 border-gray-100 overflow-hidden">
                    <img
                      src="/korean.png"
                      alt="Box 4"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Mission & Values Section */}
      <section id="mission" className="py-20 px-6 relative z-0" style={{ background: '#FFFDF3' }}>
        {/* Background grid */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: `
              linear-gradient(rgba(100, 100, 120, 0.2) 1px, transparent 1px),
              linear-gradient(90deg, rgba(100, 100, 120, 0.2) 1px, transparent 1px)
            `,
            backgroundSize: '50px 50px',
          }}
        ></div>

        <div className="relative max-w-5xl mx-auto grid md:grid-cols-2 gap-12 z-10">
          {/* Card 1 */}
          <div
            className="relative bg-white rounded-3xl p-8 overflow-hidden"
            style={{
              borderTop: '2px solid black',
              borderLeft: '2px solid black',
              borderRight: '10px solid #9ECAD6',
              borderBottom: '10px solid #F5CBCB',
            }}
          >
            <h2 className="text-4xl font-bold mb-4 text-gray-900 text-center">Our Mission</h2>
            <p className="text-gray-600 leading-relaxed text-center">
              At CampaignAI, we provide tailored AI wellness and productivity solutions to boost efficiency, drive innovation, and support growth. We help individuals and businesses optimize their routines for lasting success.
            </p>
          </div>

          {/* Card 2 */}
          <div
            className="relative bg-white rounded-3xl p-8 overflow-hidden"
            style={{
              borderTop: '2px solid black',
              borderLeft: '2px solid black',
              borderRight: '10px solid #9ECAD6',
              borderBottom: '10px solid #F5CBCB',
            }}
          >
            <h2 className="text-4xl font-bold mb-4 text-gray-900 text-center">Our Value</h2>
            <p className="text-gray-600 leading-relaxed text-center">
              CampaignAI sets the global standard in AI-driven wellness and productivity solutions, empowering organizations worldwide through innovative technologies and strategies. Join us to approach wellness and productivity.
            </p>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="py-20 px-6  relative bg-[#FFFDF3]">
        <div className="max-w-7xl mx-auto">
          {/* Heading */}
          <div className="text-center mb-16">
            <h2 className="text-5xl font-bold mb-4 text-gray-900">Key Features</h2>
            <p className="text-xl text-gray-600">Everything you need to launch campaigns faster</p>
          </div>

          {/* Features Grid with Center Lottie */}
          <div className="relative grid grid-cols-1 lg:grid-cols-3 gap-8 items-center">
            
            {/* Left Features */}
            <div className="space-y-8">
              {leftFeatures.map((feature, i) => (
                <div
                  key={i}
                  className="bg-white p-6 rounded-2xl border-4 transition-all hover:-translate-y-1 min-h-[300px] flex flex-col justify-between"
                  style={{ borderColor: feature.borderColor }}
                >
                  <div className={`w-16 h-16 bg-gradient-to-br ${feature.color} rounded-xl flex items-center justify-center text-gray-700 mb-4`}>
                    {feature.icon}
                  </div>
                  <h3 className="text-xl font-bold mb-3 text-gray-900">{feature.title}</h3>
                  <p className="text-gray-600 leading-relaxed text-sm">{feature.desc}</p>
                </div>
              ))}
            </div>

            {/* Center Lottie Animation */}
            <div className="flex justify-center items-center">
              <Player
                src="/animation1.json" 
                loop
                autoplay
                style={{ height: "400px", width: "400px" }}
              />
            </div>

            {/* Right Features */}
            <div className="space-y-8">
              {rightFeatures.map((feature, i) => (
                <div
                  key={i}
                  className="bg-white p-6 rounded-2xl border-4 transition-all hover:-translate-y-1 min-h-[300px] flex flex-col justify-between"
                  style={{ borderColor: feature.borderColor }}
                >
                  <div className={`w-16 h-16 bg-gradient-to-br ${feature.color} rounded-xl flex items-center justify-center text-gray-700 mb-4`}>
                    {feature.icon}
                  </div>
                  <h3 className="text-xl font-bold mb-3 text-gray-900">{feature.title}</h3>
                  <p className="text-gray-600 leading-relaxed text-sm">{feature.desc}</p>
                </div>
              ))}
            </div>

          </div>
        </div>
      </section>

      <section className="py-20 bg-gradient-to-br from-blue-50 to-teal-50 overflow-x-auto">
  <div className="max-w-7xl mx-auto text-center">
    <h2 className="text-5xl font-bold mb-4 text-gray-900">How It Works</h2>
    <p className="text-xl text-gray-600 mb-16">Four simple steps to campaign success</p>

    {/* Horizontal Flowchart */}
    <div className="flex items-center gap-4 justify-center min-w-max">

      {/* Start Oval */}
      <div className="flex flex-col items-center">
        <div className="px-8 py-3 rounded-full border-4 border-[#77BEC4] bg-white flex items-center justify-center shadow-sm">
          Start
        </div>
      </div>

      {/* Steps with Arrows */}
      {steps.map((step, i) => (
        <React.Fragment key={i}>
          {/* Arrow */}
          <ArrowRight className="w-8 h-8 text-gray-400" />

          {/* Step Text */}
          <div className="flex flex-col items-center max-w-[220px] text-center">
            <div className="flex flex-col items-center mb-1">
              {React.cloneElement(step.icon, { className: "w-5 h-5 text-gray-700 mb-1" })}
              <h3 className="font-bold text-gray-900 text-md">{step.title}</h3>
            </div>
            <p className="text-gray-600 text-s">{step.desc}</p>
          </div>
        </React.Fragment>
      ))}

      {/* Arrow to End */}
      <ArrowRight className="w-8 h-8 text-gray-400" />

      {/* End Oval */}
      <div className="flex flex-col items-center">
        <div className="px-8 py-3 rounded-full border-4 border-[#D37E3A] bg-white flex items-center justify-center shadow-sm">
          End
        </div>
      </div>

    </div>
  </div>
</section>

      {/* Footer */}
      <footer className="bg-gradient-to-br from-blue-100 to-teal-100  py-12 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="grid md:grid-cols-4 gap-8 mb-8">
            <div>
              <div className="text-2xl font-bold mb-4">Relatus.AI</div>
              <p className="">AI-powered campaign generation for modern marketers</p>
            </div>
            <div>
              <h4 className="font-bold mb-3">Product</h4>
              <div className="space-y-2 ">
                <div className=" cursor-pointer">Features</div>
                <div className=" cursor-pointer">Pricing</div>
                <div className=" cursor-pointer">API</div>
              </div>
            </div>
            <div>
              <h4 className="font-bold mb-3">Resources</h4>
              <div className="space-y-2 ">
                <div className=" cursor-pointer">Documentation</div>
                <div className=" cursor-pointer">Tutorials</div>
                <div className=" cursor-pointer">Blog</div>
              </div>
            </div>
            <div>
              <h4 className="font-bold mb-3">Company</h4>
              <div className="space-y-2 ">
                <div className=" cursor-pointer">About</div>
                <div className=" cursor-pointer">Contact</div>
                <div className=" cursor-pointer">Careers</div>
              </div>
            </div>
          </div>
          <div className="border-t border-gray-800 pt-8 text-center text-gray-400">
            <p>© 2024 CampaignAI. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}