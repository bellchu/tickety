package main

import (
	"strings"
	"time"
)

type riskPolicy struct {
	terminal map[string]bool
	exempt   map[string]bool
}

func statusKey(value string) string {
	return strings.Map(func(r rune) rune {
		if r >= 'A' && r <= 'Z' {
			return r + 'a' - 'A'
		}
		return r
	}, strings.Trim(value, " "))
}

var statusSeparators = strings.NewReplacer("_", " ", "-", " ")

func slaKey(value string) string {
	return statusKey(statusSeparators.Replace(value))
}

func newPolicy(extra []string) riskPolicy {
	p := riskPolicy{
		terminal: map[string]bool{"closed": true, "resolved": true, "cancelled": true},
		exempt:   map[string]bool{"canceled": true, "completed": true, "paused": true, "pending": true, "on hold": true},
	}
	for _, value := range extra {
		if strings.TrimSpace(value) != "" {
			p.terminal[statusKey(value)] = true
		}
	}
	for value := range p.terminal {
		if key := slaKey(value); key != "" {
			p.exempt[key] = true
		}
	}
	return p
}

var sentimentRisk = map[string]int{"Business-Critical": 40, "High-Impact": 30, "Moderate": 15, "Neutral": 5, "Positive": 0}
var moodRisk = map[string]int{"critical": 25, "urgent": 20, "concerned": 10, "neutral": 5, "satisfied": 0}

func contribution(weights map[string]int, key string) int {
	if weight, ok := weights[key]; ok {
		return weight
	}
	return 5
}

func (p riskPolicy) risk(t Ticket, now time.Time) int {
	priority, window := 5, 72*time.Hour
	switch t.Priority {
	case "P1":
		priority, window = 20, 4*time.Hour
	case "P2":
		priority, window = 12, 24*time.Hour
	}
	complexity := int(t.Complexity)
	if complexity == 0 {
		complexity = 1
	}
	score := priority + 4*complexity + contribution(sentimentRisk, t.Sentiment) + contribution(moodRisk, strings.ToLower(t.Mood))
	if statusKey(t.Status) == "escalated" {
		score += 25
	}
	if t.SLAPausedAt == nil && !p.exempt[slaKey(t.Status)] && !p.exempt[slaKey(t.WorkflowStatus)] && !p.exempt[slaKey(t.ExternalStatus)] {
		start := t.CreatedAt
		if t.ExternalCreatedAt != nil {
			start = *t.ExternalCreatedAt
		}
		if !start.IsZero() {
			age := now.Sub(start)
			switch {
			case age > window:
				score += 15
			case age > window/2:
				score += 8
			}
		}
	}
	return min(100, max(0, score))
}
