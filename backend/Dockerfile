# Copy to backend/Dockerfile; build context repository root.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY . .
RUN dotnet restore backend/src/SprintForge.Api/SprintForge.Api.csproj --locked-mode
RUN dotnet publish backend/src/SprintForge.Api/SprintForge.Api.csproj -c Release --no-restore -o /out
FROM mcr.microsoft.com/dotnet/aspnet:10.0
USER root
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /out ./
ENV ASPNETCORE_URLS=http://+:5080
USER app
EXPOSE 5080
ENTRYPOINT ["dotnet","SprintForge.Api.dll"]
