# backend/app/samples.py
"""Fictional sample transcripts. No real people or companies."""

SAMPLES = [
    {
        "id": "roofing-denver",
        "title": "Summit Peak Roofing",
        "subtitle": "Roofing · Denver, CO · US",
        "transcript": """Account manager (Lena): Thanks for jumping on, Mike. Tell me a bit about Summit Peak.
Mike (owner): Sure. We're a roofing company in Denver, been around nine years. Two crews, about fourteen people. Mostly residential replacements, some storm and hail work after big events.
Lena: Where do your leads come from today?
Mike: Honestly, referrals and a guy who runs our Google Ads. We spend around four grand a month there but I have no idea what it returns. We tried Angi for a while, the leads were garbage, shared with five other roofers.
Lena: What does a good month look like for you?
Mike: Twenty-five to thirty replacements. Average ticket is maybe sixteen thousand. I want to get to forty a month by summer, before hail season.
Lena: How fast do you call a new lead back right now?
Mike: Depends. My office manager, Carla, calls them when she sees the email. Could be an hour, could be next day. We lose a lot of them.
Lena: Do you use a CRM?
Mike: We use JobNimbus for jobs and estimates. Leads mostly live in Carla's inbox and a spreadsheet.
Lena: Who owns the Google Ads account?
Mike: The freelancer set it up. I think it's under his email. I'd have to ask him. We have a Facebook page but never ran ads.
Lena: And the website?
Mike: WordPress, my nephew built it. Domain is on GoDaddy, I have the login somewhere.
Lena: Would you be open to texting leads automatically within a minute?
Mike: Yeah if it sounds human. Carla would still do the inspection booking.
Lena: Budget wise, what can you put into ads per month?
Mike: I can do six to eight thousand if it actually works. I want to see cost per inspection booked.
Lena: Perfect. Anything else we should know?
Mike: I'm the one who signs off. Carla handles day to day. And we want reviews, our competitor has 400 Google reviews and we have 85.""",
    },
    {
        "id": "hvac-phoenix",
        "title": "CoolLine HVAC",
        "subtitle": "HVAC · Phoenix, AZ · US",
        "transcript": """AM (Jordan): Hi Priya, thanks for the time. Can you walk me through CoolLine?
Priya (marketing lead): Of course. We're HVAC in Phoenix metro, Mesa, Tempe, Scottsdale, Chandler. Install and repair, plus maintenance plans. Thirty-two technicians.
Jordan: What are you trying to grow?
Priya: Two things. New system installs, those are ten to fifteen thousand dollars. And maintenance memberships, we have about 1,900 members and want 3,000 by end of next year.
Jordan: Current marketing?
Priya: Google Local Services Ads, Google Ads search, and we do direct mail twice a year. LSA is good but expensive in summer. We spend roughly twelve thousand a month total.
Jordan: How are calls handled?
Priya: We have a call center of four people, they book into ServiceTitan. After hours goes to an answering service, it's bad, people hang up.
Jordan: Do you track which ad leads to a booked job?
Priya: Not really. We use CallRail on some numbers but it isn't connected to ServiceTitan revenue.
Jordan: Would you want an AI voice agent after hours?
Priya: Interested, but it has to book into ServiceTitan directly and not promise prices. Our GM is nervous about that.
Jordan: Understood. Any SMS today?
Priya: ServiceTitan sends appointment reminders. We never did marketing SMS, not sure about the legal side.
Jordan: Who has admin on Google Ads and LSA?
Priya: I do, under our company Google account. Meta, we have a Business Manager but the old agency still has admin on the ad account.
Jordan: Timeline?
Priya: We want the funnel live before May, that's when the heat hits. Our GM, Tom, approves spend over ten thousand.""",
    },
    {
        "id": "kitchens-utrecht",
        "title": "Van Dijk Keukens",
        "subtitle": "Kitchen remodeling · Utrecht · NL (EU)",
        "transcript": """Account manager (Sara): Goedemiddag Ruben, shall we do this in English for my colleague?
Ruben (co-owner): Sure, no problem.
Sara: Tell me about Van Dijk Keukens.
Ruben: We design and install custom kitchens in Utrecht and the region, up to Amersfoort and Hilversum. Showroom in Utrecht. Eleven people. Average project is around 28,000 euro.
Sara: How do customers find you now?
Ruben: Instagram mostly, we post our projects. Some Google. People fill the contact form on the website and we call them to book a showroom appointment.
Sara: What happens after the form?
Ruben: It lands in a shared mailbox, info@. My partner Eva or I reply when we can. Sometimes two days. We use Microsoft 365 and Outlook calendar for showroom bookings.
Sara: Ad spend today?
Ruben: About 1,500 per month on Instagram boosts, no real campaigns. We'd go to 4,000 if leads are qualified. Many people want a cheap IKEA-style kitchen, that's not us.
Sara: So you want to filter on budget.
Ruben: Exactly. Minimum budget 15,000.
Sara: Do you want WhatsApp follow-up? Many Dutch customers prefer it.
Ruben: Yes, WhatsApp is better than SMS here. But we must be careful with privacy, our accountant said everything must be GDPR proper and data stored in the EU.
Sara: Who manages the website?
Ruben: A small agency in Utrecht, WordPress. We own the domain via TransIP.
Sara: Anything about tracking?
Ruben: We have a cookie banner but honestly I don't know if the Meta pixel is even installed.
Sara: Who decides?
Ruben: Eva and I together. We want to start in February for the spring renovation season.""",
    },
]

SAMPLE_BY_ID = {s["id"]: s for s in SAMPLES}
