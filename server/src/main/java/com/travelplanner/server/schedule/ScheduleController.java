package com.travelplanner.server.schedule;

import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/schedule")
public class ScheduleController {

    private final ScheduleService scheduleService;

    public ScheduleController(ScheduleService scheduleService) {
        this.scheduleService = scheduleService;
    }

    /** 일정의 도착 시각을 계산하고, 장소별로 그 시각에 영업 중인지 확인한다. */
    @PostMapping("/validate")
    public ScheduleDto.ValidateResponse validate(@Valid @RequestBody ScheduleDto.ValidateRequest request) {
        return scheduleService.validate(request);
    }
}