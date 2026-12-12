using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
namespace SprintForge.IntegrationTests;

public sealed class ContractTests(ApiFixture f) : IClassFixture<ApiFixture>
{
    [Fact]
    public void Every_rest_operation_has_a_documented_response_schema_and_matching_route()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root != null && !File.Exists(Path.Combine(root.FullName, "SprintForge.slnx"))) root = root.Parent;
        Assert.NotNull(root);
        var contract = JsonNode.Parse(File.ReadAllText(Path.Combine(root.FullName, "contracts", "openapi.json")))!;
        var endpoints = f.Factory.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText?.StartsWith("/api/", StringComparison.Ordinal) == true || e.RoutePattern.RawText?.StartsWith("/health/", StringComparison.Ordinal) == true).ToList();
        var actual = endpoints.SelectMany(e => (e.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? []).Select(m => $"{m.ToLowerInvariant()} {e.RoutePattern.RawText}")).Order().ToList();
        var documented = contract["paths"]!.AsObject().SelectMany(p => p.Value!.AsObject().Select(m => $"{m.Key} {p.Key}")).Order().ToList();
        Assert.Equal(actual, documented);
        foreach (var path in contract["paths"]!.AsObject())
            foreach (var operation in path.Value!.AsObject())
            {
                var response = operation.Value!["responses"]!.AsObject().First(p => p.Key.StartsWith('2')).Value;
                Assert.NotNull(response!["content"]!["application/json"]!["schema"]);
                if (operation.Key is "post" or "patch" or "delete")
                    Assert.Contains(operation.Value!["parameters"]!.AsArray(), p => p!["name"]!.GetValue<string>() == "X-CSRF-TOKEN");
            }
    }
}
