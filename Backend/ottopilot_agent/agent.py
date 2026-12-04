"""
agent.py - The OttoPilot agent: Claude + our tools in a loop.

HOW AN AGENT LOOP WORKS
    1. Send Claude the user's request AND the list of tools it may use.
    2. Claude answers either with text (done!) or with "please run tool X
       with these inputs" (stop_reason == "tool_use").
    3. We run that tool in Python and send the result back to Claude.
    4. Repeat until Claude stops asking for tools.

    Claude is the brain that DECIDES. Our Python code is the hands that DO.
"""

import os

from .activity_tool import ActivityTool
from .food_tool import FoodTool
from .weather_tool import WeatherTool

MODEL = "claude-sonnet-5-5"
MAX_TOOL_ROUNDS = 15   # safety limit so a confused agent can't loop forever

SYSTEM_PROMPT = """You are OttoPilot, a travel-planning agent.

Trip: {destination}, {start_date} to {end_date}, {travelers} traveler(s).
Vibes: {vibes}. Total budget: ${budget_total}. Remaining: ${budget_remaining}.

How to plan:
1. Call get_weather first.
2. For each day, pick 2-3 activities with search_activities. Use indoor=true on
   days where outdoor_friendly is false.
3. Add breakfast, lunch and dinner with search_food, in the same neighborhood
   as that day's activities.
4. Prefer results with a high vibe_score; when money is tight, prefer a high
   value_score. Use the est_cost numbers from the tools; do not invent prices.
5. Stay within the remaining budget. Finish with a day-by-day itinerary and
   the estimated total cost.
"""


class TripAgent:

    def __init__(self, trip, client=None, mock_mode=False):
        self.trip = trip

        # "client" lets tests pass in a fake Claude. Normally we make a real one.
        if client is None:
            import anthropic   # only needed when we really talk to Claude
            client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
        self.client = client

        # Register the tools. A dict lets us look a tool up by its name,
        # like a Java HashMap<String, BaseTool>.
        tool_list = [
            ActivityTool(trip),
            FoodTool(trip),
            WeatherTool(trip, mock_mode=mock_mode),
        ]
        self.tools = {tool.name: tool for tool in tool_list}

        # Log of every tool call, so the frontend can show "agent activity".
        self.activity_log = []

    # ---------- public methods (what the FastAPI routes will call) ----------

    def plan_trip(self, user_request):
        """Build a full itinerary from the user's request."""
        messages = [{"role": "user", "content": user_request}]
        return self._run_loop(messages)

    def replan_day(self, current_plan, day_number, change_request):
        """Regenerate ONE day (e.g. 'make day 3 less busy') and keep the rest."""
        request = (
            f"Here is the current itinerary:\n\n{current_plan}\n\n"
            f"Only change Day {day_number}: {change_request}. "
            f"Keep every other day the same and stay on budget. "
            f"Return only the new Day {day_number}."
        )
        return self._run_loop([{"role": "user", "content": request}])

    # ---------- the agent loop ----------

    def _run_loop(self, messages):
        for _ in range(MAX_TOOL_ROUNDS):
            response = self.client.messages.create(
                model=MODEL,
                max_tokens=4000,
                system=self._system_prompt(),
                tools=[tool.to_claude_schema() for tool in self.tools.values()],
                messages=messages,
            )

            # Claude is finished: return its text answer.
            if response.stop_reason != "tool_use":
                return self._get_text(response)

            # Claude wants tools. Save its message to the conversation...
            messages.append({"role": "assistant", "content": response.content})

            # ...run every tool it asked for, and collect the results.
            tool_results = []
            for block in response.content:
                if block.type == "tool_use":
                    result_json = self._run_tool(block.name, block.input)
                    tool_results.append({
                        "type": "tool_result",
                        "tool_use_id": block.id,   # tells Claude which request this answers
                        "content": result_json,
                    })

            # Tool results go back to Claude as a "user" message.
            messages.append({"role": "user", "content": tool_results})

        return "Sorry, I couldn't finish the plan. Please try a simpler request."

    def _run_tool(self, name, tool_input):
        tool = self.tools.get(name)
        if tool is None:
            result = '{"error": "Unknown tool: ' + name + '"}'
        else:
            result = tool.run_as_json(tool_input)

        self.activity_log.append({"tool": name, "input": tool_input})
        print(f"[agent] ran {name} with {tool_input}")
        return result

    def _system_prompt(self):
        return SYSTEM_PROMPT.format(
            destination=self.trip.destination,
            start_date=self.trip.start_date,
            end_date=self.trip.end_date,
            travelers=self.trip.travelers,
            vibes=", ".join(self.trip.vibes),
            budget_total=self.trip.budget_total,
            budget_remaining=self.trip.budget_remaining,
        )

    @staticmethod
    def _get_text(response):
        return "".join(block.text for block in response.content if block.type == "text")
